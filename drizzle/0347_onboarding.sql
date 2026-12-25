-- U09 onboarding (senior-approved). Three small tables; lists match src/lib/onboarding-store.ts (a test compares them).
-- onboarding_resume: the unfinished answers of one person, so they go on from any device. Own row only. Removed in the transaction that creates the ministry
-- or on "Not now". There is no daily clean-up: a row older than 90 days is removed when that person next opens or writes it.
CREATE TABLE "onboarding_resume" (
	"user_id" text PRIMARY KEY NOT NULL,
	"audience" text,
	"goal" text,
	"ministry_name" text,
	"step" text NOT NULL,
	"wish_plan" text,
	"wish_interval" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "onboarding_resume_audience" CHECK ("onboarding_resume"."audience" is null or "onboarding_resume"."audience" in ('church', 'ministry_nonprofit', 'evangelist_missionary', 'creator')),
	CONSTRAINT "onboarding_resume_goal" CHECK ("onboarding_resume"."goal" is null or "onboarding_resume"."goal" in ('connect', 'events', 'giving', 'community')),
	CONSTRAINT "onboarding_resume_name" CHECK ("onboarding_resume"."ministry_name" is null or (length("onboarding_resume"."ministry_name") between 1 and 120 and "onboarding_resume"."ministry_name" = btrim("onboarding_resume"."ministry_name") and "onboarding_resume"."ministry_name" !~ '[[:cntrl:]]')),
	CONSTRAINT "onboarding_resume_step" CHECK ("onboarding_resume"."step" in ('type', 'goal', 'name', 'plan')),
	CONSTRAINT "onboarding_resume_wish_plan" CHECK ("onboarding_resume"."wish_plan" is null or "onboarding_resume"."wish_plan" in ('starter', 'pro', 'organization')),
	CONSTRAINT "onboarding_resume_wish_interval" CHECK ("onboarding_resume"."wish_interval" is null or "onboarding_resume"."wish_interval" in ('month', 'year'))
);--> statement-breakpoint
-- plan_wishes: "I want Starter", one per ministry, kept for the ministry's current owner (before the ministry exists it is in the person's onboarding_resume). Nothing is charged and nothing is sent.
CREATE TABLE "plan_wishes" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"plan" text NOT NULL,
	"billing_interval" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_wishes_plan" CHECK ("plan_wishes"."plan" in ('starter', 'pro', 'organization')),
	CONSTRAINT "plan_wishes_interval" CHECK ("plan_wishes"."billing_interval" is null or "plan_wishes"."billing_interval" in ('month', 'year'))
);--> statement-breakpoint
-- ministry_first_steps: the goal chosen at the start and whether the Home card was hidden. Only new ministries have a row; current owners and admins only
-- (a collaborator sees nothing). hidden_at hides the card for every owner and admin of the ministry.
CREATE TABLE "ministry_first_steps" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"goal" text,
	"hidden_at" timestamp with time zone,
	CONSTRAINT "ministry_first_steps_goal" CHECK ("ministry_first_steps"."goal" is null or "ministry_first_steps"."goal" in ('connect', 'events', 'giving', 'community'))
);--> statement-breakpoint
ALTER TABLE "onboarding_resume" ADD CONSTRAINT "onboarding_resume_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_wishes" ADD CONSTRAINT "plan_wishes_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_wishes" ADD CONSTRAINT "plan_wishes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ministry_first_steps" ADD CONSTRAINT "ministry_first_steps_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE public.onboarding_resume ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.onboarding_resume FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.plan_wishes ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.plan_wishes FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.ministry_first_steps ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.ministry_first_steps FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.onboarding_resume, public.plan_wishes, public.ministry_first_steps FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.onboarding_resume, public.plan_wishes TO harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT ON public.ministry_first_steps TO harvest_app;--> statement-breakpoint
GRANT UPDATE (hidden_at) ON public.ministry_first_steps TO harvest_app;--> statement-breakpoint
CREATE POLICY onboarding_resume_own ON public.onboarding_resume TO harvest_app
  USING (user_id = nullif(current_setting('app.user_id', true), ''))
  WITH CHECK (user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY plan_wishes_owner ON public.plan_wishes TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.tenant_id = plan_wishes.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '') AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) = 'owner'))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND created_by = nullif(current_setting('app.user_id', true), '') AND EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.tenant_id = plan_wishes.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '') AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) = 'owner'));--> statement-breakpoint
CREATE POLICY ministry_first_steps_admins ON public.ministry_first_steps TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.tenant_id = ministry_first_steps.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '') AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.tenant_id = ministry_first_steps.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '') AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')));--> statement-breakpoint
-- "Plan your first event" is ticked by any event, drafts too. The app role cannot read events, so one definer answers yes or no, for the signed-in
-- ministry only, through the read policy the plan counts use (0244).
CREATE FUNCTION public.ministry_first_event(p_tenant uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE found_one boolean;
DECLARE prior text := coalesce(current_setting('app.ministry_plan_count', true), '');
BEGIN
  IF p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid THEN
    RAISE insufficient_privilege USING MESSAGE = 'Events are looked up for the signed-in ministry only.';
  END IF;
  PERFORM set_config('app.ministry_plan_count', 'on', true);
  SELECT EXISTS (SELECT 1 FROM public.events WHERE tenant_id = p_tenant) INTO found_one;
  PERFORM set_config('app.ministry_plan_count', prior, true);
  RETURN found_one;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.ministry_first_event(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.ministry_first_event(uuid) TO harvest_app;--> statement-breakpoint
SELECT public.account_guard_table('public.onboarding_resume', 'user_id');--> statement-breakpoint
SELECT public.account_guard_table('public.plan_wishes', 'created_by');--> statement-breakpoint
-- In "Download my data"; the unfinished answers are deleted with the account and a wish is detached from the person (the users row stays).
DO $$
DECLARE definition text; patched text;
  live text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$;
  mine constant text := $m$user_id = nullif(current_setting('app.user_id', true), '')$m$;
  wished constant text := $m$created_by = nullif(current_setting('app.user_id', true), '')$m$;
  cleared constant text := 'DELETE FROM public.onboarding_resume WHERE user_id = actor;
  UPDATE public.plan_wishes SET created_by = NULL WHERE created_by = actor;
  ';
BEGIN
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.onboarding_resume FOR SELECT TO %I USING (current_setting('app.account_export', true) = 'on' AND %s)$p$, current_user, mine);
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.plan_wishes FOR SELECT TO %I USING (current_setting('app.account_export', true) = 'on' AND %s)$p$, current_user, wished);
  EXECUTE format($p$CREATE POLICY account_erase_user_id ON public.onboarding_resume TO %I USING (%s AND %s)$p$, current_user, mine, live);
  EXECUTE format($p$CREATE POLICY account_erase_wish ON public.plan_wishes TO %I
    USING ((%s OR created_by IS NULL) AND %s) WITH CHECK (created_by IS DISTINCT FROM nullif(current_setting('app.user_id', true), '') AND %s)$p$, current_user, wished, live, live);
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, $a$SELECT 'personalPins',$a$, $s$SELECT 'unfinishedSetup', coalesce(jsonb_agg(jsonb_build_object('audience', o.audience, 'goal', o.goal, 'ministryName', o.ministry_name, 'step', o.step, 'wishPlan', o.wish_plan, 'wishInterval', o.wish_interval, 'updatedAt', o.updated_at)), '[]') FROM public.onboarding_resume o WHERE o.user_id = actor
    UNION ALL SELECT 'planWishes', coalesce(jsonb_agg(jsonb_build_object('ministryId', w.tenant_id, 'plan', w.plan, 'interval', w.billing_interval, 'createdAt', w.created_at)), '[]') FROM public.plan_wishes w WHERE w.created_by = actor
    UNION ALL SELECT 'personalPins',$s$);
  IF definition = patched THEN RAISE EXCEPTION 'onboarding: expected an export anchor'; END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.sessions WHERE user_id = actor;', cleared || 'DELETE FROM public.sessions WHERE user_id = actor;');
  IF pg_catalog.length(patched) - pg_catalog.length(definition) <> pg_catalog.length(cleared) THEN
    RAISE EXCEPTION 'onboarding: expected one deletion anchor';
  END IF;
  EXECUTE patched;
END $$;
