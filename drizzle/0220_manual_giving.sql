CREATE TABLE "giving_receipt_numbers" (
	"tenant_id" uuid NOT NULL,
	"number" bigint NOT NULL,
	"entry_id" uuid,
	"contact_id" uuid,
	"year" integer,
	"currency" text,
	CONSTRAINT "giving_receipt_numbers_tenant_id_number_pk" PRIMARY KEY("tenant_id","number"),
	CONSTRAINT "giving_receipt_subject" CHECK (num_nonnulls("giving_receipt_numbers"."entry_id", "giving_receipt_numbers"."contact_id") = 1 and ("giving_receipt_numbers"."year" is not null) = ("giving_receipt_numbers"."contact_id" is not null) and ("giving_receipt_numbers"."currency" is not null) = ("giving_receipt_numbers"."contact_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "giving_receipt_settings" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"footer" text DEFAULT '' NOT NULL,
	"last_number" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "giving_receipt_footer" CHECK (length("giving_receipt_settings"."footer") <= 1000)
);
--> statement-breakpoint
CREATE TABLE "giving_recurrences" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"contact_id" uuid,
	"supporter_name" text,
	"amount_cents" bigint NOT NULL,
	"currency" text NOT NULL,
	"frequency" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	CONSTRAINT "giving_recurrences_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "giving_recurrence_subject" CHECK (num_nonnulls("giving_recurrences"."contact_id", "giving_recurrences"."supporter_name") = 1 and ("giving_recurrences"."supporter_name" is null or length(btrim("giving_recurrences"."supporter_name")) between 1 and 120)),
	CONSTRAINT "giving_recurrence_schedule" CHECK ("giving_recurrences"."frequency" in ('weekly','monthly','quarterly','yearly') and "giving_recurrences"."starts_on" >= date '1900-01-01' and ("giving_recurrences"."ends_on" is null or "giving_recurrences"."ends_on" >= "giving_recurrences"."starts_on")),
	CONSTRAINT "giving_recurrence_amount" CHECK ("giving_recurrences"."amount_cents" between 1 and 1000000000000 and "giving_recurrences"."currency" in ('USD','EUR','GBP','CAD','AUD','NZD','CHF','ZAR','BRL','MXN','INR','PHP','KES','NGN','GHS','RON'))
);
--> statement-breakpoint
CREATE TABLE "giving_reminders" (
	"tenant_id" uuid NOT NULL,
	"recurrence_id" uuid NOT NULL,
	"due_on" date NOT NULL,
	"recipient_user_id" text NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "giving_reminders_tenant_id_recurrence_id_due_on_recipient_user_id_pk" PRIMARY KEY("tenant_id","recurrence_id","due_on","recipient_user_id")
);
--> statement-breakpoint
ALTER TABLE "giving_ledger_entries" DROP CONSTRAINT "giving_ledger_reason";--> statement-breakpoint
ALTER TABLE "giving_ledger_entries" ALTER COLUMN "fundraising_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "giving_ledger_entries" ADD COLUMN "campaign_id" uuid;--> statement-breakpoint
ALTER TABLE "giving_ledger_entries" ADD COLUMN "fund_name" text;--> statement-breakpoint
ALTER TABLE "giving_receipt_numbers" ADD CONSTRAINT "giving_receipt_numbers_tenant_id_giving_receipt_settings_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."giving_receipt_settings"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "giving_receipt_numbers" ADD CONSTRAINT "giving_receipt_entry_fk" FOREIGN KEY ("tenant_id","entry_id") REFERENCES "public"."giving_ledger_entries"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "giving_receipt_numbers" ADD CONSTRAINT "giving_receipt_contact_fk" FOREIGN KEY ("tenant_id","contact_id") REFERENCES "public"."contacts"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "giving_receipt_settings" ADD CONSTRAINT "giving_receipt_settings_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "giving_recurrences" ADD CONSTRAINT "giving_recurrences_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "giving_recurrences" ADD CONSTRAINT "giving_recurrence_contact_fk" FOREIGN KEY ("tenant_id","contact_id") REFERENCES "public"."contacts"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "giving_reminders" ADD CONSTRAINT "giving_reminder_recurrence_fk" FOREIGN KEY ("tenant_id","recurrence_id") REFERENCES "public"."giving_recurrences"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "giving_reminders" ADD CONSTRAINT "giving_reminder_member_fk" FOREIGN KEY ("tenant_id","recipient_user_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "giving_receipt_entry_idx" ON "giving_receipt_numbers" USING btree ("tenant_id","entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "giving_receipt_statement_idx" ON "giving_receipt_numbers" USING btree ("tenant_id","contact_id","year","currency");--> statement-breakpoint
CREATE INDEX "giving_recurrence_contact_idx" ON "giving_recurrences" USING btree ("tenant_id","contact_id");--> statement-breakpoint
CREATE INDEX "giving_reminder_inbox_idx" ON "giving_reminders" USING btree ("tenant_id","recipient_user_id","created_at");--> statement-breakpoint
ALTER TABLE "giving_ledger_entries" ADD CONSTRAINT "giving_ledger_outreach_fk" FOREIGN KEY ("tenant_id","campaign_id") REFERENCES "public"."campaigns"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "giving_ledger_entries" ADD CONSTRAINT "giving_ledger_destination" CHECK (("giving_ledger_entries"."fundraising_id" is null and "giving_ledger_entries"."pledge_id" is null and num_nonnulls("giving_ledger_entries"."campaign_id", "giving_ledger_entries"."fund_name") <= 1)
    or ("giving_ledger_entries"."fundraising_id" is not null and "giving_ledger_entries"."campaign_id" is null and "giving_ledger_entries"."fund_name" is null));--> statement-breakpoint
ALTER TABLE "giving_ledger_entries" ADD CONSTRAINT "giving_ledger_currency" CHECK ("giving_ledger_entries"."currency" in ('USD','EUR','GBP','CAD','AUD','NZD','CHF','ZAR','BRL','MXN','INR','PHP','KES','NGN','GHS','RON'));--> statement-breakpoint
ALTER TABLE "giving_ledger_entries" ADD CONSTRAINT "giving_ledger_fund_name" CHECK (length(btrim("giving_ledger_entries"."fund_name")) between 1 and 120);--> statement-breakpoint
ALTER TABLE "giving_ledger_entries" ADD CONSTRAINT "giving_ledger_reason" CHECK ("giving_ledger_entries"."reason" in ('entered_in_error', 'wrong_amount', 'wrong_campaign', 'other', 'refunded'));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.guard_giving_ledger_entry() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE original public.giving_ledger_entries%ROWTYPE; campaign_status text;
BEGIN
  IF NEW.correction_of IS NULL THEN
    IF NEW.fundraising_id IS NOT NULL THEN
      SELECT status INTO campaign_status FROM public.fundraising_campaigns WHERE (tenant_id, id) = (NEW.tenant_id, NEW.fundraising_id);
      IF campaign_status IS NULL OR campaign_status NOT IN ('draft', 'published', 'closed') THEN
        RAISE EXCEPTION 'campaign does not accept gifts' USING ERRCODE = '23514';
      END IF;
    ELSIF NEW.campaign_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.campaigns WHERE (tenant_id, id) = (NEW.tenant_id, NEW.campaign_id) AND archived_at IS NULL
    ) THEN
      RAISE EXCEPTION 'campaign does not accept gifts' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  SELECT * INTO original FROM public.giving_ledger_entries WHERE (tenant_id, id) = (NEW.tenant_id, NEW.correction_of);
  IF NOT FOUND OR original.kind <> 'gift' OR original.currency <> NEW.currency
    OR (original.fundraising_id, original.pledge_id, original.campaign_id, original.fund_name)
       IS DISTINCT FROM (NEW.fundraising_id, NEW.pledge_id, NEW.campaign_id, NEW.fund_name) THEN
    RAISE EXCEPTION 'invalid correction' USING ERRCODE = '23514';
  END IF;
  IF NEW.kind = 'reversal' AND NEW.amount_cents <> -original.amount_cents THEN
    RAISE EXCEPTION 'invalid correction' USING ERRCODE = '23514';
  END IF;
  IF NEW.kind = 'gift' AND NOT EXISTS (
    SELECT 1 FROM public.giving_ledger_entries r
    WHERE (r.tenant_id, r.correction_of) = (NEW.tenant_id, original.id) AND r.kind = 'reversal' AND r.reason <> 'refunded'
  ) THEN
    RAISE EXCEPTION 'invalid correction' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
DO $$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.live_heartbeat_purge') || ',';
  addition constant text := quote_literal('app.manual_giving_contact_tenant') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_get_functiondef(signature::regprocedure);
    IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN
      RAISE EXCEPTION 'manual giving: expected one scope anchor in %', signature;
    END IF;
    EXECUTE replace(definition, anchor, anchor || addition);
  END LOOP;
END $$;
--> statement-breakpoint
DO $$
DECLARE relation_name text;
  owner_scope constant text := 'tenant_id = nullif(current_setting(''app.manual_giving_contact_tenant'', true), '''')::uuid';
  own_staff constant text := 'public.giving_can(tenant_id, ''owner_admin'') AND recipient_user_id = nullif(current_setting(''app.user_id'', true), '''')';
BEGIN
  FOREACH relation_name IN ARRAY ARRAY['giving_receipt_settings', 'giving_receipt_numbers', 'giving_recurrences', 'giving_reminders'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation_name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', relation_name);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, harvest_app', relation_name);
    IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'harvest_worker') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM harvest_worker', relation_name);
    END IF;
    IF relation_name <> 'giving_reminders' THEN
      EXECUTE format('CREATE POLICY giving_staff ON public.%I TO harvest_app USING (public.giving_can(tenant_id, ''owner_admin'')) WITH CHECK (public.giving_can(tenant_id, ''owner_admin''))', relation_name);
    ELSE
      EXECUTE format('CREATE POLICY giving_reminder_staff ON public.giving_reminders TO harvest_app USING (%s) WITH CHECK (%s)', own_staff, own_staff);
    END IF;
  END LOOP;
  FOREACH relation_name IN ARRAY ARRAY['giving_receipt_numbers', 'giving_recurrences'] LOOP
    EXECUTE format('CREATE POLICY giving_contact_read ON public.%I FOR SELECT TO %I USING (%s)', relation_name, current_user, owner_scope);
    EXECUTE format('CREATE POLICY giving_contact_delete ON public.%I FOR DELETE TO %I USING (%s)', relation_name, current_user, owner_scope);
  END LOOP;
  EXECUTE format('CREATE POLICY giving_contact_merge ON public.giving_recurrences FOR UPDATE TO %I USING (%s) WITH CHECK (%s)', current_user, owner_scope, owner_scope);
END $$;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (footer, last_number) ON public.giving_receipt_settings TO harvest_app;
GRANT SELECT, INSERT ON public.giving_receipt_numbers, public.giving_recurrences TO harvest_app;
GRANT UPDATE (ends_on) ON public.giving_recurrences TO harvest_app;
GRANT SELECT, INSERT, UPDATE (read_at) ON public.giving_reminders TO harvest_app;
--> statement-breakpoint
CREATE FUNCTION public.manual_giving_contact_before_rekey() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.manual_giving_contact_tenant', true);
BEGIN
  PERFORM set_config('app.manual_giving_contact_tenant', OLD.tenant_id::text, true);
  DELETE FROM public.giving_recurrences WHERE (tenant_id, contact_id) = (OLD.tenant_id, OLD.id);
  DELETE FROM public.giving_receipt_numbers WHERE (tenant_id, contact_id) = (OLD.tenant_id, OLD.id);
  PERFORM set_config('app.manual_giving_contact_tenant', coalesce(prior, ''), true);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.manual_giving_contact_tenant', coalesce(prior, ''), true);
  RAISE;
END $$;
REVOKE ALL ON FUNCTION public.manual_giving_contact_before_rekey() FROM PUBLIC, harvest_app;
CREATE TRIGGER manual_giving_contact_before_rekey BEFORE UPDATE OF id ON public.contacts
  FOR EACH ROW WHEN (OLD.id IS DISTINCT FROM NEW.id AND NEW.erased_at IS NOT NULL)
  EXECUTE FUNCTION public.manual_giving_contact_before_rekey();
--> statement-breakpoint
DO $$
DECLARE definition text := pg_get_functiondef('public.merge_contacts_scoped(uuid,uuid,uuid)'::regprocedure);
  anchor constant text := 'UPDATE public.giving_contact_links SET contact_id = p_target WHERE tenant_id = p_tenant AND contact_id = p_source;';
  addition constant text := $patch$
  DECLARE prior_giving_scope text := current_setting('app.manual_giving_contact_tenant', true);
  BEGIN
    PERFORM set_config('app.manual_giving_contact_tenant', p_tenant::text, true);
    UPDATE public.giving_recurrences SET contact_id = p_target WHERE (tenant_id, contact_id) = (p_tenant, p_source);
    PERFORM set_config('app.manual_giving_contact_tenant', coalesce(prior_giving_scope, ''), true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('app.manual_giving_contact_tenant', coalesce(prior_giving_scope, ''), true);
    RAISE;
  END;
$patch$;
BEGIN
  IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN
    RAISE EXCEPTION 'manual giving: expected one merge anchor';
  END IF;
  EXECUTE replace(definition, anchor, anchor || addition);
END $$;
