CREATE TABLE "giving_statement_mappings" (
	"tenant_id" uuid NOT NULL,
	"layout" text NOT NULL,
	"mapping" jsonb NOT NULL,
	CONSTRAINT "giving_statement_mappings_tenant_id_layout_pk" PRIMARY KEY("tenant_id","layout")
);
--> statement-breakpoint
CREATE TABLE "giving_statement_rows" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"gift_date" date,
	"amount_cents" bigint,
	"currency" text,
	"reference" text,
	"counterparty_name" text,
	"fingerprint" text,
	"expires_at" timestamp with time zone,
	"gift_id" uuid,
	CONSTRAINT "giving_statement_rows_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "giving_statement_row_payload" CHECK (("giving_statement_rows"."gift_id" is null and num_nonnulls("giving_statement_rows"."gift_date", "giving_statement_rows"."amount_cents", "giving_statement_rows"."currency", "giving_statement_rows"."fingerprint", "giving_statement_rows"."expires_at") = 5
    and "giving_statement_rows"."amount_cents" between 1 and 1000000000000 and "giving_statement_rows"."fingerprint" ~ '^[0-9a-f]{64}$') or
    ("giving_statement_rows"."gift_id" is not null and num_nonnulls("giving_statement_rows"."gift_date", "giving_statement_rows"."amount_cents", "giving_statement_rows"."currency", "giving_statement_rows"."reference", "giving_statement_rows"."counterparty_name", "giving_statement_rows"."fingerprint", "giving_statement_rows"."expires_at") = 0))
);
--> statement-breakpoint
ALTER TABLE "giving_ledger_entries" ADD COLUMN "statement_fingerprint" text;--> statement-breakpoint
ALTER TABLE "giving_statement_mappings" ADD CONSTRAINT "giving_statement_mappings_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "giving_statement_rows" ADD CONSTRAINT "giving_statement_rows_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "giving_statement_rows" ADD CONSTRAINT "giving_statement_row_gift_fk" FOREIGN KEY ("tenant_id","gift_id") REFERENCES "public"."giving_ledger_entries"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "giving_statement_row_pending_idx" ON "giving_statement_rows" USING btree ("tenant_id","fingerprint") WHERE "giving_statement_rows"."fingerprint" is not null;--> statement-breakpoint
CREATE INDEX "giving_statement_row_expiry_idx" ON "giving_statement_rows" USING btree ("expires_at","tenant_id","id") WHERE "giving_statement_rows"."expires_at" is not null;--> statement-breakpoint
CREATE INDEX "giving_statement_row_review_idx" ON "giving_statement_rows" USING btree ("tenant_id","expires_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "giving_ledger_statement_fingerprint_idx" ON "giving_ledger_entries" USING btree ("tenant_id","statement_fingerprint") WHERE "giving_ledger_entries"."statement_fingerprint" is not null;--> statement-breakpoint
ALTER TABLE "giving_ledger_entries" ADD CONSTRAINT "giving_ledger_statement_gift" CHECK ("giving_ledger_entries"."statement_fingerprint" is null or ("giving_ledger_entries"."kind" = 'gift' and "giving_ledger_entries"."correction_of" is null and "giving_ledger_entries"."statement_fingerprint" ~ '^[0-9a-f]{64}$'));
--> statement-breakpoint
ALTER TABLE public.giving_statement_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.giving_statement_mappings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.giving_statement_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.giving_statement_rows FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.giving_statement_mappings, public.giving_statement_rows FROM PUBLIC, harvest_app;
GRANT SELECT, INSERT, UPDATE (mapping) ON public.giving_statement_mappings TO harvest_app;
GRANT SELECT, INSERT, DELETE ON public.giving_statement_rows TO harvest_app;
GRANT UPDATE (gift_id, gift_date, amount_cents, currency, reference, counterparty_name, fingerprint, expires_at) ON public.giving_statement_rows TO harvest_app;
CREATE POLICY giving_statement_mapping_staff ON public.giving_statement_mappings TO harvest_app
  USING (public.giving_can(tenant_id, 'owner_admin')) WITH CHECK (public.giving_can(tenant_id, 'owner_admin'));
CREATE POLICY giving_statement_read ON public.giving_statement_rows FOR SELECT TO harvest_app
  USING (public.giving_can(tenant_id, 'owner_admin'));
CREATE POLICY giving_statement_stage ON public.giving_statement_rows FOR INSERT TO harvest_app
  WITH CHECK (public.giving_can(tenant_id, 'owner_admin') AND gift_id IS NULL
    AND expires_at <= transaction_timestamp() + interval '720 hours');
CREATE POLICY giving_statement_confirm ON public.giving_statement_rows FOR UPDATE TO harvest_app
  USING (public.giving_can(tenant_id, 'owner_admin') AND expires_at > statement_timestamp())
  WITH CHECK (public.giving_can(tenant_id, 'owner_admin') AND gift_id IS NOT NULL);
CREATE POLICY giving_statement_discard ON public.giving_statement_rows FOR DELETE TO harvest_app
  USING (public.giving_can(tenant_id, 'owner_admin') AND gift_id IS NULL);
--> statement-breakpoint
DO $$
DECLARE
  def text := pg_get_functiondef('public.retention_rule_batch(text,integer)'::regprocedure);
  anchor constant text := '  WHEN ''retention_run_logs'' THEN';
  scope constant text := 'current_setting(''app.retention_jobs'', true) = ''on'' AND expires_at <= now()';
  prior text := current_setting('app.retention_jobs', true);
BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'harvest_worker') THEN
    REVOKE ALL ON public.giving_statement_mappings, public.giving_statement_rows FROM harvest_worker;
  END IF;
  EXECUTE format('CREATE POLICY giving_statement_expired_read ON public.giving_statement_rows FOR SELECT TO %I USING (%s)', current_user, scope);
  EXECUTE format('CREATE POLICY giving_statement_expired_lock ON public.giving_statement_rows FOR UPDATE TO %I USING (%s) WITH CHECK (false)', current_user, scope);
  EXECUTE format('CREATE POLICY giving_statement_expired_delete ON public.giving_statement_rows FOR DELETE TO %I USING (%s)', current_user, scope);
  IF length(def) - length(replace(def, anchor, '')) <> length(anchor) THEN
    RAISE EXCEPTION 'giving statement import: expected one retention rule anchor';
  END IF;
  EXECUTE replace(def, anchor, $rule$  WHEN 'giving_statement_rows' THEN
    WITH candidates AS (
      SELECT tenant_id, id FROM public.giving_statement_rows WHERE expires_at <= now()
      ORDER BY expires_at, tenant_id, id LIMIT p_limit FOR UPDATE SKIP LOCKED
    )
    DELETE FROM public.giving_statement_rows r USING candidates c WHERE (r.tenant_id, r.id) = (c.tenant_id, c.id);
    GET DIAGNOSTICS deleted = ROW_COUNT;
$rule$ || anchor);
  PERFORM set_config('app.retention_jobs', 'on', true);
  INSERT INTO public.retention_rule_status(rule, interval_hours) VALUES ('giving_statement_rows', 24);
  PERFORM set_config('app.retention_jobs', coalesce(prior, ''), true);
END $$;
--> statement-breakpoint
DO $$
DECLARE def text := pg_get_functiondef('public.retention_run_rule(text,boolean)'::regprocedure);
  patch record;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ($old$DECLARE outcome jsonb; error_code text;$old$, $new$DECLARE outcome jsonb; error_code text; prior jsonb;$new$),
    ($old$  PERFORM public.blog_scope_clear();$old$, $new$  prior := public.blog_scope_clear();$new$),
    ($old$  PERFORM set_config('app.retention_jobs','',true);$old$, $new$  PERFORM public.blog_scope_restore(prior);$new$)
  ) AS p(anchor, replacement) LOOP
    IF length(def) - length(replace(def, patch.anchor, '')) <> length(patch.anchor) THEN
      RAISE EXCEPTION 'giving statement import: expected one retention scope anchor';
    END IF;
    def := replace(def, patch.anchor, patch.replacement);
  END LOOP;
  EXECUTE def;
END $$;
