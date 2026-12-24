CREATE TABLE "automation_runs" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"step" text NOT NULL,
	"source_id" uuid NOT NULL,
	"record_id" uuid,
	"ran_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "automation_runs_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "automation_runs_once" UNIQUE("tenant_id","step","source_id")
);
--> statement-breakpoint
CREATE TABLE "automation_steps" (
	"tenant_id" uuid NOT NULL,
	"step" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"enabled_at" timestamp with time zone,
	CONSTRAINT "automation_steps_tenant_id_step_pk" PRIMARY KEY("tenant_id","step"),
	CONSTRAINT "automation_steps_known" CHECK ("automation_steps"."step" in ('followup_task','project_report') and (not "automation_steps"."enabled" or "automation_steps"."enabled_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_steps" ADD CONSTRAINT "automation_steps_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "automation_runs_recent" ON "automation_runs" USING btree ("tenant_id","ran_at");--> statement-breakpoint
-- Ministry rows; who may switch a step or run it is checked on the server (owners and admins). Nothing is ever removed by the app.
ALTER TABLE public.automation_steps ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.automation_steps FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.automation_runs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.automation_runs FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.automation_steps, public.automation_runs FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE POLICY automation_steps_tenant ON public.automation_steps TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY automation_runs_tenant ON public.automation_runs TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.automation_steps TO harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT ON public.automation_runs TO harvest_app;--> statement-breakpoint
GRANT UPDATE (record_id) ON public.automation_runs TO harvest_app;
--> statement-breakpoint
-- The second lock behind the server's check: only an owner's or admin's session reads or writes these rows. A helper with the Settings right does not.
ALTER POLICY automation_steps_tenant ON public.automation_steps
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.tenant_id = automation_steps.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '') AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.tenant_id = automation_steps.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '') AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')));--> statement-breakpoint
ALTER POLICY automation_runs_tenant ON public.automation_runs
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.tenant_id = automation_runs.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '') AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.workspace_members m
    WHERE m.tenant_id = automation_runs.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '') AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')));--> statement-breakpoint
-- A task a step makes was assigned by nobody: its notice carries no actor, and only an owner's or admin's session may write such a notice.
DO $$ DECLARE original text; patched text;
BEGIN
  original := pg_catalog.pg_get_functiondef('public.guard_crm_notification()'::regprocedure);
  patched := pg_catalog.replace(original, 'AND NEW.actor_user_id IS DISTINCT FROM',
    'AND NOT (NEW.kind = ''task_assigned'' AND NEW.actor_user_id IS NULL AND EXISTS (SELECT 1 FROM public.workspace_members w WHERE w.tenant_id = NEW.tenant_id AND w.user_id = nullif(current_setting(''app.user_id'', true), '''') AND public.access_role(w.tenant_id, w.user_id, ''owner_admin'', w.role_id) IN (''owner'', ''admin''))) AND NEW.actor_user_id IS DISTINCT FROM');
  IF patched = original THEN RAISE EXCEPTION 'missing notification provenance anchor'; END IF;
  EXECUTE patched;
END $$;
