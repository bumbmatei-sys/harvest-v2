CREATE TABLE "personal_reading_plans" (
	"user_id" text NOT NULL,
	"plan_id" uuid NOT NULL,
	"done" integer[] DEFAULT '{}' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_reading_plans_user_id_plan_id_pk" PRIMARY KEY("user_id","plan_id"),
	CONSTRAINT "personal_reading_plans_done" CHECK (cardinality("personal_reading_plans"."done") <= 366)
);
--> statement-breakpoint
CREATE TABLE "reading_plans" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"draft" jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"published" jsonb,
	"review_reason" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reading_plans_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "reading_plans_id" UNIQUE("id"),
	CONSTRAINT "reading_plans_status" CHECK ("reading_plans"."status" in ('draft', 'submitted', 'approved', 'rejected', 'suspended') and "reading_plans"."version" > 0),
	CONSTRAINT "reading_plans_size" CHECK (jsonb_typeof("reading_plans"."draft") = 'object' and pg_column_size("reading_plans"."draft") <= 262144)
);
--> statement-breakpoint
ALTER TABLE "personal_reading_plans" ADD CONSTRAINT "personal_reading_plans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_reading_plans" ADD CONSTRAINT "personal_reading_plans_plan_id_reading_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."reading_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_plans" ADD CONSTRAINT "reading_plans_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_plans" ADD CONSTRAINT "reading_plans_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "personal_reading_plans_plan_idx" ON "personal_reading_plans" USING btree ("plan_id");
--> statement-breakpoint
-- Reading plans. The ministry's owners and admins (and collaborators with Courses at manage, as catalog_staff) read and write drafts; the review state and the
-- published copy change only through the definers below. A person's followed plans and progress are theirs alone, in their export and account deletion.
DO $$
DECLARE definition text; patched text;
BEGIN
  ALTER TABLE public.reading_plans ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.reading_plans FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON public.reading_plans FROM PUBLIC, harvest_app;
  GRANT SELECT, DELETE ON public.reading_plans TO harvest_app;
  GRANT INSERT (tenant_id, id, draft, created_by), UPDATE (draft, version, updated_at) ON public.reading_plans TO harvest_app;
  CREATE POLICY reading_plans_staff ON public.reading_plans TO harvest_app
    USING (public.catalog_staff(tenant_id)) WITH CHECK (public.catalog_staff(tenant_id));
  EXECUTE format($p$CREATE POLICY reading_plans_definer ON public.reading_plans TO %I
    USING (current_setting('app.reading_plans', true) = 'on') WITH CHECK (current_setting('app.reading_plans', true) = 'on')$p$, current_user);
  -- The ministry's name is shown beside its approved plan.
  EXECUTE format($p$CREATE POLICY reading_plans_ministry_name ON public.workspaces FOR SELECT TO %I
    USING (current_setting('app.reading_plans', true) = 'on')$p$, current_user);

  ALTER TABLE public.personal_reading_plans ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.personal_reading_plans FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON public.personal_reading_plans FROM PUBLIC, harvest_app;
  GRANT SELECT, DELETE ON public.personal_reading_plans TO harvest_app;
  GRANT UPDATE (done, updated_at) ON public.personal_reading_plans TO harvest_app;
  EXECUTE format($p$CREATE POLICY own_reading_plans ON public.personal_reading_plans TO harvest_app, %I
    USING (user_id = nullif(current_setting('app.user_id', true),''))
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true),''))$p$, current_user);
  -- Follower numbers only, inside reading_plan_followers().
  EXECUTE format($p$CREATE POLICY reading_plans_followers ON public.personal_reading_plans FOR SELECT TO %I
    USING (current_setting('app.reading_plans', true) = 'on')$p$, current_user);

  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'personalPins',$p$, $p$SELECT 'personalReadingPlans', coalesce(jsonb_agg(to_jsonb(s) - 'user_id'),'[]') FROM public.personal_reading_plans s WHERE s.user_id = actor
    UNION ALL SELECT 'personalPins',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing reading plans export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $p$DELETE FROM public.personal_reading_plans WHERE user_id = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing reading plans deletion anchor'; END IF;
  EXECUTE patched;
END $$;
--> statement-breakpoint
-- The ministry sends its draft for review, or takes its plan out of the public list. Returns ok, not_found or conflict.
CREATE FUNCTION public.reading_plan_transition(p_tenant uuid, p_id uuid, p_action text, p_version integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE plan public.reading_plans; outcome text := 'ok';
BEGIN
  IF public.catalog_staff(p_tenant) IS NOT TRUE THEN RETURN 'not_found'; END IF;
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT * INTO plan FROM public.reading_plans r WHERE r.tenant_id = p_tenant AND r.id = p_id FOR UPDATE;
  IF NOT FOUND THEN outcome := 'not_found';
  ELSIF p_action = 'withdraw' AND plan.status <> 'suspended' THEN
    UPDATE public.reading_plans SET status = 'draft', published = NULL, review_reason = NULL, version = version + 1, updated_at = clock_timestamp()
      WHERE tenant_id = p_tenant AND id = p_id;
  ELSIF p_action = 'submit' AND plan.status IN ('draft', 'rejected', 'approved') AND plan.version = p_version
    AND coalesce(jsonb_array_length(plan.draft->'days'), 0) > 0 THEN
    UPDATE public.reading_plans SET status = 'submitted', review_reason = NULL, version = version + 1, updated_at = clock_timestamp()
      WHERE tenant_id = p_tenant AND id = p_id;
  ELSE outcome := 'conflict';
  END IF;
  PERFORM set_config('app.reading_plans', '', true);
  RETURN outcome;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_reading_plan_queue(p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  IF public.platform_staff_role(actor) IS NULL THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT coalesce(jsonb_agg(q.item ORDER BY q.updated_at, q.id), '[]'::jsonb) INTO result FROM (
    SELECT r.updated_at, r.id, jsonb_build_object('id', r.id, 'ministry', w.name, 'draft', r.draft, 'version', r.version, 'submittedAt', r.updated_at) AS item
    FROM public.reading_plans r JOIN public.workspaces w ON w.tenant_id = r.tenant_id
    WHERE r.status = 'submitted' ORDER BY r.updated_at, r.id LIMIT least(greatest(coalesce(p_limit, 25), 1), 100)) q;
  PERFORM set_config('app.reading_plans', '', true);
  PERFORM public.platform_staff_log(actor, 'reading_plan.queue', 'queue', 'submitted', NULL);
  RETURN result;
END $$;
--> statement-breakpoint
-- Approve or reject the submitted version the reviewer saw. Suspending a published plan and lifting a suspension ignore the version, so a ministry's edit
-- cannot put off a takedown; a lifted plan returns to draft and needs a new approval. Returns the new state, not_found, stale or not_reviewable.
CREATE FUNCTION public.platform_reading_plan_decide(p_id uuid, p_decision text, p_reason text, p_version integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); plan public.reading_plans; outcome text;
BEGIN
  IF public.platform_staff_role(actor) IS NULL THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approve', 'reject', 'suspend', 'reinstate') THEN RAISE EXCEPTION 'invalid review decision'; END IF;
  -- Any reviewer may stop a plan at once; only an admin may lift that, as in Discover.
  IF p_decision = 'reinstate' AND public.platform_staff_role(actor) <> 'admin' THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT * INTO plan FROM public.reading_plans r WHERE r.id = p_id FOR UPDATE;
  IF NOT FOUND THEN outcome := 'not_found';
  ELSIF p_decision IN ('approve', 'reject') AND plan.version IS DISTINCT FROM p_version THEN outcome := 'stale';
  ELSIF p_decision = 'approve' AND plan.status = 'submitted' THEN
    outcome := 'approved';
    UPDATE public.reading_plans SET status = outcome, published = draft, review_reason = NULL, version = version + 1, updated_at = clock_timestamp() WHERE id = p_id;
  ELSIF p_decision = 'reject' AND plan.status = 'submitted' THEN
    outcome := 'rejected';
    UPDATE public.reading_plans SET status = outcome, review_reason = p_reason, version = version + 1, updated_at = clock_timestamp() WHERE id = p_id;
  ELSIF p_decision = 'suspend' AND plan.published IS NOT NULL THEN
    outcome := 'suspended';
    UPDATE public.reading_plans SET status = outcome, published = NULL, review_reason = p_reason, version = version + 1, updated_at = clock_timestamp() WHERE id = p_id;
  ELSIF p_decision = 'reinstate' AND plan.status = 'suspended' THEN
    outcome := 'draft';
    UPDATE public.reading_plans SET status = outcome, review_reason = NULL, version = version + 1, updated_at = clock_timestamp() WHERE id = p_id;
  ELSE outcome := 'not_reviewable';
  END IF;
  PERFORM set_config('app.reading_plans', '', true);
  IF outcome IN ('approved', 'rejected', 'suspended', 'draft') THEN
    PERFORM public.platform_staff_log(actor, 'reading_plan.' || p_decision, 'reading_plan', p_id::text, plan.tenant_id);
  END IF;
  RETURN outcome;
END $$;
--> statement-breakpoint
-- The published plans with their ids, for staff to take one down. 50 a page.
CREATE FUNCTION public.platform_reading_plan_published(p_page integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  IF public.platform_staff_role(actor) IS NULL THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT coalesce(jsonb_agg(q.item ORDER BY q.title, q.id), '[]'::jsonb) INTO result FROM (
    SELECT r.id, r.published->>'title' AS title, jsonb_build_object('id', r.id, 'title', r.published->>'title', 'ministry', w.name) AS item
    FROM public.reading_plans r JOIN public.workspaces w ON w.tenant_id = r.tenant_id
    WHERE r.published IS NOT NULL ORDER BY r.published->>'title', r.id OFFSET (greatest(coalesce(p_page, 1), 1) - 1) * 50 LIMIT 51) q;
  PERFORM set_config('app.reading_plans', '', true);
  PERFORM public.platform_staff_log(actor, 'reading_plan.published', 'queue', 'published', NULL);
  RETURN result;
END $$;
--> statement-breakpoint
-- How many people follow each of a ministry's plans (numbers only, never who), for its own staff.
CREATE FUNCTION public.reading_plan_followers(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb := '{}'::jsonb;
BEGIN
  IF public.catalog_staff(p_tenant) IS NOT TRUE THEN RETURN result; END IF;
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT coalesce(jsonb_object_agg(q.plan_id, q.n), '{}'::jsonb) INTO result FROM (
    SELECT p.plan_id, count(*)::integer AS n FROM public.personal_reading_plans p JOIN public.reading_plans r ON r.id = p.plan_id
    WHERE r.tenant_id = p_tenant GROUP BY p.plan_id) q;
  PERFORM set_config('app.reading_plans', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
-- Approved plans, as anyone may read them: the list (50 a page) carries the number of days; one plan by id carries the days.
CREATE FUNCTION public.reading_plans_published(p_id uuid DEFAULT NULL, p_page integer DEFAULT 1) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT coalesce(jsonb_agg(q.item ORDER BY q.title, q.id), '[]'::jsonb) INTO result FROM (
    SELECT r.id, r.published->>'title' AS title, jsonb_build_object('id', r.id, 'title', r.published->>'title', 'description', coalesce(r.published->>'description', ''),
      'ministry', w.name, 'days', CASE WHEN p_id IS NULL THEN to_jsonb(jsonb_array_length(r.published->'days')) ELSE r.published->'days' END) AS item
    FROM public.reading_plans r JOIN public.workspaces w ON w.tenant_id = r.tenant_id
    WHERE r.published IS NOT NULL AND (p_id IS NULL OR r.id = p_id) ORDER BY r.published->>'title', r.id
    OFFSET (greatest(coalesce(p_page, 1), 1) - 1) * 50 LIMIT 51) q;
  PERFORM set_config('app.reading_plans', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.reading_plan_follow(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); open boolean;
BEGIN
  IF actor IS NULL OR p_id IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT true INTO open FROM public.reading_plans r WHERE r.id = p_id AND r.published IS NOT NULL FOR SHARE;
  PERFORM set_config('app.reading_plans', '', true);
  IF open THEN INSERT INTO public.personal_reading_plans (user_id, plan_id) VALUES (actor, p_id) ON CONFLICT DO NOTHING; END IF;
  RETURN coalesce(open, false);
END $$;
--> statement-breakpoint
-- The caller's own followed plans in one read, each with its published copy where there still is one.
CREATE FUNCTION public.my_reading_plans() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  IF actor IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT coalesce(jsonb_agg(q.item ORDER BY q.started_at DESC, q.plan_id), '[]'::jsonb) INTO result FROM (
    SELECT p.started_at, p.plan_id, jsonb_build_object('planId', p.plan_id, 'done', to_jsonb(p.done), 'startedAt', p.started_at, 'title', r.published->>'title',
      'description', r.published->>'description', 'ministry', w.name, 'days', r.published->'days') AS item
    FROM public.personal_reading_plans p
      LEFT JOIN public.reading_plans r ON r.id = p.plan_id AND r.published IS NOT NULL
      LEFT JOIN public.workspaces w ON w.tenant_id = r.tenant_id
    WHERE p.user_id = actor) q;
  PERFORM set_config('app.reading_plans', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.reading_plan_transition(uuid, uuid, text, integer), public.platform_reading_plan_queue(integer),
  public.platform_reading_plan_decide(uuid, text, text, integer), public.platform_reading_plan_published(integer), public.reading_plan_followers(uuid),
  public.reading_plans_published(uuid, integer), public.reading_plan_follow(uuid), public.my_reading_plans() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reading_plan_transition(uuid, uuid, text, integer), public.platform_reading_plan_queue(integer),
  public.platform_reading_plan_decide(uuid, text, text, integer), public.platform_reading_plan_published(integer), public.reading_plan_followers(uuid),
  public.reading_plans_published(uuid, integer), public.reading_plan_follow(uuid), public.my_reading_plans() TO harvest_app;
--> statement-breakpoint
-- Add the new flag exactly once to each reset function, found by name so the latest body is the one changed.
DO $$ DECLARE fn text; def text; marker constant text := '''app.events_tenant''';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, marker, '')) <> length(marker) OR position('app.reading_plans' IN def) > 0 THEN
      RAISE EXCEPTION 'reading plans: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, marker, marker || ',''app.reading_plans''');
  END LOOP;
END $$;
--> statement-breakpoint
-- No new rows for a deleted account (0282).
SELECT public.account_guard_table('public.personal_reading_plans', 'user_id');
