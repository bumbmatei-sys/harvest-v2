CREATE TABLE "campaign_report_money" (
	"tenant_id" uuid NOT NULL,
	"report_id" uuid NOT NULL,
	"currency" text NOT NULL,
	"raised_cents" bigint NOT NULL,
	CONSTRAINT "campaign_report_money_tenant_id_report_id_currency_pk" PRIMARY KEY("tenant_id","report_id","currency")
);
--> statement-breakpoint
CREATE TABLE "campaign_reports" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"figures" jsonb,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_by" text,
	"finished_by" text,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaign_reports_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "campaign_reports_version" UNIQUE("tenant_id","campaign_id","version"),
	CONSTRAINT "campaign_report_state" CHECK ("campaign_reports"."status" in ('draft', 'review', 'finished') and char_length("campaign_reports"."summary") <= 5000 and ("campaign_reports"."status" = 'finished') = ("campaign_reports"."figures" is not null))
);
--> statement-breakpoint
ALTER TABLE "campaign_report_money" ADD CONSTRAINT "campaign_report_money_tenant_id_report_id_campaign_reports_tenant_id_id_fk" FOREIGN KEY ("tenant_id","report_id") REFERENCES "public"."campaign_reports"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_reports" ADD CONSTRAINT "campaign_reports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_reports" ADD CONSTRAINT "campaign_reports_finished_by_users_id_fk" FOREIGN KEY ("finished_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_reports" ADD CONSTRAINT "campaign_reports_tenant_id_campaign_id_campaigns_tenant_id_id_fk" FOREIGN KEY ("tenant_id","campaign_id") REFERENCES "public"."campaigns"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "campaign_reports_open" ON "campaign_reports" USING btree ("tenant_id","campaign_id") WHERE "campaign_reports"."status" <> 'finished';
--> statement-breakpoint
-- Anyone who may read projects reads reports; owners, admins and members draft them; only an owner or admin finishes one, and a finished report
-- can't be changed. Money raised is its own table, one row per currency: whoever finishes writes it, only those who may see gifts read it.
ALTER TABLE public.campaign_reports ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.campaign_reports FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.campaign_report_money ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.campaign_report_money FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.campaign_reports, public.campaign_report_money FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT ON public.campaign_reports, public.campaign_report_money TO harvest_app;--> statement-breakpoint
GRANT UPDATE (status, summary, figures, revision, finished_by, finished_at, updated_at) ON public.campaign_reports TO harvest_app;--> statement-breakpoint
CREATE POLICY campaign_reports_read ON public.campaign_reports FOR SELECT TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = campaign_reports.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) IN ('owner', 'admin', 'member', 'viewer')));--> statement-breakpoint
CREATE POLICY campaign_reports_create ON public.campaign_reports FOR INSERT TO harvest_app
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND created_by = nullif(current_setting('app.user_id', true), '') AND status = 'draft'
    AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = campaign_reports.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) IN ('owner', 'admin', 'member')));--> statement-breakpoint
CREATE POLICY campaign_reports_change ON public.campaign_reports FOR UPDATE TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND status <> 'finished'
    AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = campaign_reports.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) IN ('owner', 'admin', 'member')))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = campaign_reports.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) = ANY (CASE WHEN campaign_reports.status = 'finished' THEN ARRAY['owner','admin'] ELSE ARRAY['owner','admin','member'] END)));--> statement-breakpoint
CREATE POLICY campaign_report_money_read ON public.campaign_report_money FOR SELECT TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = campaign_report_money.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND public.access_role(m.tenant_id, m.user_id, 'giving', m.role_id) IN ('owner', 'admin')));--> statement-breakpoint
CREATE POLICY campaign_report_money_create ON public.campaign_report_money FOR INSERT TO harvest_app
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND EXISTS (SELECT 1 FROM public.campaign_reports r WHERE r.tenant_id = campaign_report_money.tenant_id AND r.id = campaign_report_money.report_id AND r.status = 'review')
    AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = campaign_report_money.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) IN ('owner', 'admin')));--> statement-breakpoint
-- The accounts behind a report: in "Download my data", and detached on account deletion (as campaign links, 0295).
DO $$
DECLARE definition text; patched text;
  live text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$;
  mine constant text := $m$(created_by = nullif(current_setting('app.user_id', true), '') OR finished_by = nullif(current_setting('app.user_id', true), ''))$m$;
  cleared constant text := 'UPDATE public.campaign_reports SET created_by = CASE WHEN created_by = actor THEN NULL ELSE created_by END, finished_by = CASE WHEN finished_by = actor THEN NULL ELSE finished_by END WHERE created_by = actor OR finished_by = actor;
  ';
BEGIN
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.campaign_reports FOR SELECT TO %I USING (current_setting('app.account_export', true) = 'on' AND %s)$p$, current_user, mine);
  EXECUTE format($p$CREATE POLICY account_erase_report ON public.campaign_reports TO %I
    USING ((%s OR created_by IS NULL OR finished_by IS NULL) AND %s)
    WITH CHECK (created_by IS DISTINCT FROM nullif(current_setting('app.user_id', true), '') AND finished_by IS DISTINCT FROM nullif(current_setting('app.user_id', true), '') AND %s)$p$, current_user, mine, live, live);
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, $a$SELECT 'volunteerRoles'$a$, $a$SELECT 'projectReports', coalesce(jsonb_agg(x ORDER BY created_at, id), '[]') FROM (
      SELECT r.created_at, r.id, jsonb_build_object('id', r.id, 'ministryId', r.tenant_id, 'projectId', r.campaign_id, 'version', r.version, 'status', r.status, 'createdAt', r.created_at) x
      FROM public.campaign_reports r WHERE r.created_by = actor OR r.finished_by = actor ORDER BY r.created_at, r.id LIMIT cap + 1) q
    UNION ALL
    SELECT 'volunteerRoles'$a$);
  IF patched = definition THEN RAISE EXCEPTION 'campaign reports: expected an export anchor'; END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.sessions WHERE user_id = actor;', cleared || 'DELETE FROM public.sessions WHERE user_id = actor;');
  IF pg_catalog.length(patched) - pg_catalog.length(definition) <> pg_catalog.length(cleared) THEN
    RAISE EXCEPTION 'campaign reports: expected one deletion anchor';
  END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
SELECT public.account_guard_table('public.campaign_reports', 'created_by');--> statement-breakpoint
SELECT public.account_guard_table('public.campaign_reports', 'finished_by');
