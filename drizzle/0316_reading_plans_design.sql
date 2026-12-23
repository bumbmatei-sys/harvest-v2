CREATE TABLE "personal_saved_plans" (
	"user_id" text NOT NULL,
	"plan_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_saved_plans_user_id_plan_id_pk" PRIMARY KEY("user_id","plan_id")
);
--> statement-breakpoint
CREATE TABLE "reading_plan_cover_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"uploader_id" text,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"checksum" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reading_plan_cover_files_key_unique" UNIQUE("key"),
	CONSTRAINT "reading_plan_cover_mime" CHECK ("reading_plan_cover_files"."mime" in ('image/jpeg','image/png','image/webp')),
	CONSTRAINT "reading_plan_cover_name" CHECK (length(btrim("reading_plan_cover_files"."name")) between 1 and 200),
	CONSTRAINT "reading_plan_cover_size" CHECK ("reading_plan_cover_files"."size" between 1 and 10485760),
	CONSTRAINT "reading_plan_cover_checksum" CHECK ("reading_plan_cover_files"."checksum" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "reading_plan_cover_status" CHECK ("reading_plan_cover_files"."status" in ('pending','uploaded','quarantined','ready')),
	CONSTRAINT "reading_plan_cover_key" CHECK ("reading_plan_cover_files"."key" = 'workspaces/' || "reading_plan_cover_files"."tenant_id"::text || '/reading-plans/covers/' || "reading_plan_cover_files"."id"::text)
);
--> statement-breakpoint
ALTER TABLE "reading_plans" DROP CONSTRAINT "reading_plans_size";--> statement-breakpoint
ALTER TABLE "personal_reading_plans" ADD COLUMN "done_days" uuid[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "personal_reading_plans" ADD COLUMN "start_date" date;--> statement-breakpoint
ALTER TABLE "personal_reading_plans" ADD COLUMN "parts" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "personal_reading_plans" ADD COLUMN "finished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "personal_reading_plans" ADD COLUMN "stars" smallint;--> statement-breakpoint
ALTER TABLE "personal_reading_plans" ADD COLUMN "reminder_at" time;--> statement-breakpoint
ALTER TABLE "personal_reading_plans" ADD COLUMN "reminder_zone" text;--> statement-breakpoint
ALTER TABLE "reading_plans" ADD COLUMN "published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "personal_saved_plans" ADD CONSTRAINT "personal_saved_plans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_saved_plans" ADD CONSTRAINT "personal_saved_plans_plan_id_reading_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."reading_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_plan_cover_files" ADD CONSTRAINT "reading_plan_cover_files_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_plan_cover_files" ADD CONSTRAINT "reading_plan_cover_files_uploader_id_users_id_fk" FOREIGN KEY ("uploader_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "personal_saved_plans_plan_idx" ON "personal_saved_plans" USING btree ("plan_id");--> statement-breakpoint
CREATE INDEX "reading_plan_cover_files_tenant" ON "reading_plan_cover_files" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "personal_reading_plans" ADD CONSTRAINT "personal_reading_plans_parts" CHECK (jsonb_typeof("personal_reading_plans"."parts") = 'object' and pg_column_size("personal_reading_plans"."parts") <= 131072);--> statement-breakpoint
ALTER TABLE "personal_reading_plans" ADD CONSTRAINT "personal_reading_plans_stars" CHECK ("personal_reading_plans"."stars" between 1 and 5);--> statement-breakpoint
ALTER TABLE "personal_reading_plans" ADD CONSTRAINT "personal_reading_plans_reminder" CHECK (("personal_reading_plans"."reminder_at" is null) = ("personal_reading_plans"."reminder_zone" is null) and length("personal_reading_plans"."reminder_zone") <= 64);--> statement-breakpoint
ALTER TABLE "reading_plans" ADD CONSTRAINT "reading_plans_size" CHECK (jsonb_typeof("reading_plans"."draft") = 'object' and pg_column_size("reading_plans"."draft") <= 1048576);
--> statement-breakpoint
-- Reading plans, new design. The person's new columns and saved plans are theirs alone; the ministry learns only a total from five.
DO $$
DECLARE definition text; patched text;
BEGIN
  GRANT UPDATE (start_date, parts, finished_at, stars, reminder_at, reminder_zone) ON public.personal_reading_plans TO harvest_app;

  ALTER TABLE public.personal_saved_plans ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.personal_saved_plans FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON public.personal_saved_plans FROM PUBLIC, harvest_app;
  GRANT SELECT, DELETE ON public.personal_saved_plans TO harvest_app;
  EXECUTE format($p$CREATE POLICY own_saved_plans ON public.personal_saved_plans TO harvest_app, %I
    USING (user_id = nullif(current_setting('app.user_id', true),''))
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true),''))$p$, current_user);

  -- A ministry's plan covers: its catalogue staff upload them; readers get one only through reading_plan_cover().
  ALTER TABLE public.reading_plan_cover_files ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.reading_plan_cover_files FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON public.reading_plan_cover_files FROM PUBLIC, harvest_app;
  GRANT SELECT, INSERT ON public.reading_plan_cover_files TO harvest_app;
  GRANT UPDATE (status) ON public.reading_plan_cover_files TO harvest_app;
  CREATE POLICY reading_plan_covers_staff ON public.reading_plan_cover_files TO harvest_app
    USING (public.catalog_staff(tenant_id)) WITH CHECK (public.catalog_staff(tenant_id));
  EXECUTE format($p$CREATE POLICY reading_plan_covers_definer ON public.reading_plan_cover_files FOR SELECT TO %I
    USING (current_setting('app.reading_plans', true) = 'on')$p$, current_user);
  -- The ministry's public address, to open its page from a plan.
  EXECUTE format($p$CREATE POLICY reading_plans_ministry_page ON public.bio_pages FOR SELECT TO %I
    USING (current_setting('app.reading_plans', true) = 'on')$p$, current_user);

  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'personalReadingPlans',$p$, $p$SELECT 'personalSavedPlans', coalesce(jsonb_agg(to_jsonb(s) - 'user_id'),'[]') FROM public.personal_saved_plans s WHERE s.user_id = actor
    UNION ALL SELECT 'personalReadingPlans',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing saved plans export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := replace(definition, 'DELETE FROM public.personal_reading_plans WHERE user_id = actor;', $p$DELETE FROM public.personal_saved_plans WHERE user_id = actor;
  DELETE FROM public.personal_reading_plans WHERE user_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing saved plans deletion anchor'; END IF;
  EXECUTE patched;
END $$;
--> statement-breakpoint
SELECT public.account_guard_table('public.personal_saved_plans', 'user_id');
--> statement-breakpoint
-- Plans published before this migration count as published when last changed.
SELECT set_config('app.reading_plans', 'on', true);
--> statement-breakpoint
UPDATE public.reading_plans SET published_at = updated_at WHERE published IS NOT NULL;
--> statement-breakpoint
SELECT set_config('app.reading_plans', '', true);
--> statement-breakpoint
CREATE FUNCTION public.reading_plan_published_at() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.published IS NOT NULL AND OLD.published IS NULL THEN NEW.published_at := clock_timestamp(); END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER reading_plan_published_at BEFORE UPDATE OF published ON public.reading_plans
  FOR EACH ROW EXECUTE FUNCTION public.reading_plan_published_at();
--> statement-breakpoint
-- What a card needs of an approved plan. Called only inside the functions below, with app.reading_plans on.
CREATE FUNCTION public.reading_plan_card(r public.reading_plans) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('id', r.id, 'title', r.published->>'title', 'description', coalesce(r.published->>'description', ''),
    'ministry', (SELECT w.name FROM public.workspaces w WHERE w.tenant_id = r.tenant_id),
    'days', jsonb_array_length(r.published->'days'), 'topics', coalesce(r.published->'topics', '[]'::jsonb),
    'cover', (SELECT f.id FROM public.reading_plan_cover_files f WHERE f.tenant_id = r.tenant_id AND f.id::text = r.published->>'cover' AND f.status = 'ready'),
    'books', (SELECT coalesce(jsonb_agg(DISTINCT p->>'book'), '[]'::jsonb) FROM jsonb_array_elements(r.published->'days') d, jsonb_array_elements(d->'passages') p),
    'publishedAt', r.published_at)
$$;
--> statement-breakpoint
-- Approved plans: the list (50 a page) as cards; one plan by id with its days, its ministry's page and, from five readers, how many.
CREATE OR REPLACE FUNCTION public.reading_plans_published(p_id uuid DEFAULT NULL, p_page integer DEFAULT 1) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb; plan public.reading_plans; readers integer; page record;
BEGIN
  PERFORM set_config('app.reading_plans', 'on', true);
  IF p_id IS NULL THEN
    SELECT coalesce(jsonb_agg(public.reading_plan_card(q) ORDER BY q.published->>'title', q.id), '[]'::jsonb) INTO result FROM (
      SELECT * FROM public.reading_plans r WHERE r.published IS NOT NULL ORDER BY r.published->>'title', r.id
      OFFSET (greatest(coalesce(p_page, 1), 1) - 1) * 50 LIMIT 51) q;
  ELSE
    SELECT * INTO plan FROM public.reading_plans r WHERE r.id = p_id AND r.published IS NOT NULL;
    IF FOUND THEN
      SELECT count(*)::integer INTO readers FROM public.personal_reading_plans p WHERE p.plan_id = p_id;
      SELECT b.handle, b.published_photo_file_id IS NOT NULL AS logo INTO page FROM public.bio_pages b WHERE b.tenant_id = plan.tenant_id AND b.status = 'published' AND b.visibility = 'public';
      result := jsonb_build_array(public.reading_plan_card(plan) || jsonb_build_object('days', plan.published->'days', 'handle', page.handle,
        'logo', coalesce(page.logo, false), 'readers', CASE WHEN readers >= 5 THEN readers END));
    ELSE
      result := '[]'::jsonb;
    END IF;
  END IF;
  PERFORM set_config('app.reading_plans', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.my_reading_plans() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  IF actor IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT coalesce(jsonb_agg(q.item ORDER BY q.updated_at DESC, q.plan_id), '[]'::jsonb) INTO result FROM (
    SELECT p.updated_at, p.plan_id, jsonb_build_object('planId', p.plan_id, 'done', to_jsonb(p.done_days), 'parts', p.parts, 'startedAt', p.started_at,
      'startDate', p.start_date, 'finishedAt', p.finished_at, 'stars', p.stars, 'reminderAt', to_char(p.reminder_at, 'HH24:MI'), 'reminderZone', p.reminder_zone,
      'title', r.published->>'title', 'description', r.published->>'description', 'ministry', w.name,
      'cover', (SELECT f.id FROM public.reading_plan_cover_files f WHERE f.tenant_id = r.tenant_id AND f.id::text = r.published->>'cover' AND f.status = 'ready'),
      'days', r.published->'days') AS item
    FROM public.personal_reading_plans p
      LEFT JOIN public.reading_plans r ON r.id = p.plan_id AND r.published IS NOT NULL
      LEFT JOIN public.workspaces w ON w.tenant_id = r.tenant_id
    WHERE p.user_id = actor) q;
  PERFORM set_config('app.reading_plans', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.reading_plan_save(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); open boolean;
BEGIN
  IF actor IS NULL OR p_id IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT true INTO open FROM public.reading_plans r WHERE r.id = p_id AND r.published IS NOT NULL FOR SHARE;
  PERFORM set_config('app.reading_plans', '', true);
  IF open THEN INSERT INTO public.personal_saved_plans (user_id, plan_id) VALUES (actor, p_id) ON CONFLICT DO NOTHING; END IF;
  RETURN coalesce(open, false);
END $$;
--> statement-breakpoint
-- The caller's saved plans that are still published, newest first.
CREATE FUNCTION public.my_saved_plans() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  IF actor IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT coalesce(jsonb_agg(public.reading_plan_card(r) ORDER BY s.created_at DESC, r.id), '[]'::jsonb) INTO result
    FROM public.personal_saved_plans s JOIN public.reading_plans r ON r.id = s.plan_id AND r.published IS NOT NULL
    WHERE s.user_id = actor;
  PERFORM set_config('app.reading_plans', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
-- The stored file of a plan's cover: the approved one for anyone; with p_draft, the draft's for the ministry's staff and Harvest staff.
CREATE FUNCTION public.reading_plan_cover(p_id uuid, p_draft boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); plan public.reading_plans; result jsonb; chosen text;
  prior text := current_setting('app.tenant_id', true); staff boolean := false;
BEGIN
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT * INTO plan FROM public.reading_plans r WHERE r.id = p_id;
  PERFORM set_config('app.reading_plans', '', true);
  IF plan.id IS NULL THEN RETURN NULL; END IF;
  IF NOT p_draft THEN chosen := plan.published->>'cover';
  ELSIF actor IS NOT NULL THEN
    -- catalog_staff answers for the ministry of the transaction; a picture request has none, so name the plan's for the question only.
    PERFORM set_config('app.tenant_id', plan.tenant_id::text, true);
    staff := public.catalog_staff(plan.tenant_id) IS TRUE OR public.platform_staff_role(actor) IS NOT NULL;
    PERFORM set_config('app.tenant_id', coalesce(prior, ''), true);
    IF staff THEN chosen := plan.draft->>'cover'; END IF;
  END IF;
  IF chosen IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT jsonb_build_object('key', f.key, 'name', f.name, 'mime', f.mime) INTO result FROM public.reading_plan_cover_files f
    WHERE f.tenant_id = plan.tenant_id AND f.id::text = chosen AND f.status = 'ready';
  PERFORM set_config('app.reading_plans', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.reading_plan_published_at(), public.reading_plan_card(public.reading_plans), public.reading_plan_save(uuid),
  public.my_saved_plans(), public.reading_plan_cover(uuid, boolean) FROM PUBLIC, harvest_app;
GRANT EXECUTE ON FUNCTION public.reading_plan_save(uuid), public.my_saved_plans(), public.reading_plan_cover(uuid, boolean) TO harvest_app;
--> statement-breakpoint
-- Every day of a plan has its own id, which progress is kept under. Existing days get one now: a draft day equal to a published one keeps that
-- day's id, else the id at the same place when still free, else a new one. New writes get theirs from the server.
DO $$
DECLARE plan record; day record; published jsonb; draft jsonb; ids text[]; used text[]; pick text; n integer;
BEGIN
  PERFORM set_config('app.reading_plans', 'on', true);
  FOR plan IN SELECT r.tenant_id, r.id, r.draft, r.published FROM public.reading_plans r LOOP
    published := plan.published; draft := plan.draft;
    IF published IS NOT NULL AND jsonb_typeof(published->'days') = 'array' THEN
      SELECT jsonb_set(published, '{days}', coalesce(jsonb_agg(d.value || jsonb_build_object('id', gen_random_uuid()) ORDER BY d.ord), '[]'::jsonb))
        INTO published FROM jsonb_array_elements(published->'days') WITH ORDINALITY d(value, ord);
    END IF;
    IF jsonb_typeof(draft->'days') = 'array' THEN
      n := jsonb_array_length(draft->'days'); ids := array_fill(NULL::text, ARRAY[n]); used := '{}';
      FOR day IN SELECT d.value, d.ord::integer AS ord FROM jsonb_array_elements(draft->'days') WITH ORDINALITY d(value, ord) LOOP
        SELECT p.value->>'id' INTO pick FROM jsonb_array_elements(coalesce(published->'days', '[]'::jsonb)) WITH ORDINALITY p(value, ord)
          WHERE (p.value - 'id') = day.value AND NOT (p.value->>'id' = ANY(used)) ORDER BY abs(p.ord - day.ord) LIMIT 1;
        IF pick IS NOT NULL THEN ids[day.ord] := pick; used := used || pick; END IF;
      END LOOP;
      FOR i IN 1..n LOOP
        IF ids[i] IS NULL THEN
          pick := published->'days'->(i - 1)->>'id';
          IF pick IS NULL OR pick = ANY(used) THEN pick := gen_random_uuid()::text; END IF;
          ids[i] := pick; used := used || pick;
        END IF;
      END LOOP;
      SELECT jsonb_set(draft, '{days}', coalesce(jsonb_agg(d.value || jsonb_build_object('id', ids[d.ord::integer]) ORDER BY d.ord), '[]'::jsonb))
        INTO draft FROM jsonb_array_elements(draft->'days') WITH ORDINALITY d(value, ord);
    END IF;
    EXECUTE 'UPDATE public.reading_plans SET draft = $1, published = $2 WHERE tenant_id = $3 AND id = $4' USING draft, published, plan.tenant_id, plan.id;
  END LOOP;
  -- What people had read moves from day numbers to day ids; who had read every day gets the finish date.
  ALTER TABLE public.personal_reading_plans NO FORCE ROW LEVEL SECURITY;
  UPDATE public.personal_reading_plans p SET
    done_days = ARRAY(SELECT (coalesce(r.published, r.draft)->'days'->(x.n - 1)->>'id')::uuid FROM unnest(p.done) x(n)
      WHERE coalesce(r.published, r.draft)->'days'->(x.n - 1)->>'id' IS NOT NULL ORDER BY x.n),
    finished_at = CASE WHEN r.published IS NOT NULL AND jsonb_array_length(r.published->'days') > 0 AND
      (SELECT count(*) FROM unnest(p.done) x(n) WHERE x.n BETWEEN 1 AND jsonb_array_length(r.published->'days')) = jsonb_array_length(r.published->'days')
      THEN p.updated_at END
    FROM public.reading_plans r WHERE r.id = p.plan_id;
  ALTER TABLE public.personal_reading_plans FORCE ROW LEVEL SECURITY;
  PERFORM set_config('app.reading_plans', '', true);
END $$;
--> statement-breakpoint
GRANT UPDATE (done_days) ON public.personal_reading_plans TO harvest_app;
--> statement-breakpoint
-- The ministry's own staff learn a number of readers only from five; below that only that there are some (null).
CREATE OR REPLACE FUNCTION public.reading_plan_followers(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb := '{}'::jsonb;
BEGIN
  IF public.catalog_staff(p_tenant) IS NOT TRUE THEN RETURN result; END IF;
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT coalesce(jsonb_object_agg(q.plan_id, CASE WHEN q.n >= 5 THEN q.n END), '{}'::jsonb) INTO result FROM (
    SELECT p.plan_id, count(*)::integer AS n FROM public.personal_reading_plans p JOIN public.reading_plans r ON r.id = p.plan_id
    WHERE r.tenant_id = p_tenant GROUP BY p.plan_id) q;
  PERFORM set_config('app.reading_plans', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
-- The caller's running plans that have a reminder, without their texts: what the bell needs to decide which are due.
CREATE FUNCTION public.my_reading_reminders() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  IF actor IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('planId', p.plan_id, 'title', r.published->>'title', 'reminderAt', to_char(p.reminder_at, 'HH24:MI'),
      'reminderZone', p.reminder_zone, 'startDate', coalesce(p.start_date, (p.started_at AT TIME ZONE 'UTC')::date), 'days', jsonb_array_length(r.published->'days'),
      'done', (SELECT coalesce(jsonb_agg(d.ord ORDER BY d.ord), '[]'::jsonb) FROM jsonb_array_elements(r.published->'days') WITH ORDINALITY d(value, ord)
        WHERE d.value->>'id' = ANY(p.done_days::text[]))) ORDER BY p.started_at DESC, p.plan_id), '[]'::jsonb) INTO result
    FROM public.personal_reading_plans p JOIN public.reading_plans r ON r.id = p.plan_id AND r.published IS NOT NULL
    WHERE p.user_id = actor AND p.reminder_at IS NOT NULL AND p.finished_at IS NULL;
  PERFORM set_config('app.reading_plans', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
-- Covers nobody uses any more (replaced, abandoned, or their plan deleted) are removed by the cover cleanup worker, as event covers are: after a
-- day in which no plan's draft or published copy names them.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY reading_plan_covers_cleanup ON public.reading_plan_cover_files TO %I
    USING (current_setting('app.reading_plan_cleanup', true) = 'on') WITH CHECK (current_setting('app.reading_plan_cleanup', true) = 'on')$p$, current_user);
  EXECUTE format($p$CREATE POLICY reading_plans_cover_cleanup ON public.reading_plans FOR SELECT TO %I
    USING (current_setting('app.reading_plan_cleanup', true) = 'on')$p$, current_user);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.reading_plan_cover_unused(p_skip uuid[]) RETURNS TABLE(file_id uuid, object_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
BEGIN
  IF session_user <> 'harvest_worker' THEN RAISE insufficient_privilege; END IF;
  PERFORM set_config('app.reading_plan_cleanup', 'on', true);
  RETURN QUERY SELECT f.id, f.key FROM public.reading_plan_cover_files f
    WHERE f.created_at < statement_timestamp() - interval '24 hours' AND NOT (f.id = ANY(coalesce(p_skip, '{}')))
      AND NOT EXISTS (SELECT FROM public.reading_plans r WHERE r.tenant_id = f.tenant_id AND (r.draft->>'cover' = f.id::text OR r.published->>'cover' = f.id::text))
    ORDER BY f.created_at, f.id LIMIT 1 FOR UPDATE OF f SKIP LOCKED;
  PERFORM set_config('app.reading_plan_cleanup', '', true);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.reading_plan_cover_removed(p_file uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE removed boolean;
BEGIN
  IF session_user <> 'harvest_worker' THEN RAISE insufficient_privilege; END IF;
  PERFORM set_config('app.reading_plan_cleanup', 'on', true);
  DELETE FROM public.reading_plan_cover_files WHERE id = p_file;
  removed := FOUND;
  PERFORM set_config('app.reading_plan_cleanup', '', true);
  RETURN removed;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.my_reading_reminders(), public.reading_plan_cover_unused(uuid[]), public.reading_plan_cover_removed(uuid) FROM PUBLIC, harvest_app;
GRANT EXECUTE ON FUNCTION public.my_reading_reminders() TO harvest_app;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN
    GRANT EXECUTE ON FUNCTION public.reading_plan_cover_unused(uuid[]), public.reading_plan_cover_removed(uuid) TO harvest_worker;
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "personal_reading_plans" DROP CONSTRAINT "personal_reading_plans_done";--> statement-breakpoint
ALTER TABLE "personal_reading_plans" DROP COLUMN "done";--> statement-breakpoint
ALTER TABLE "personal_reading_plans" ADD CONSTRAINT "personal_reading_plans_done_days" CHECK (cardinality("personal_reading_plans"."done_days") <= 366);
--> statement-breakpoint
-- The cleanup flag is reset with the others (0296 added app.reading_plans the same way).
DO $$ DECLARE fn text; def text; marker constant text := '''app.reading_plans''';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, marker, '')) <> length(marker) OR position('app.reading_plan_cleanup' IN def) > 0 THEN
      RAISE EXCEPTION 'reading plan cover cleanup: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, marker, marker || ',''app.reading_plan_cleanup''');
  END LOOP;
END $$;
