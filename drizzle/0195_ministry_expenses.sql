CREATE TABLE "ministry_expenses" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid,
	"spent_on" date NOT NULL,
	"category" text NOT NULL,
	"note" text,
	"amount_cents" bigint NOT NULL,
	"currency" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"fingerprint" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"voided_at" timestamp with time zone,
	CONSTRAINT "ministry_expenses_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "ministry_expense_currency" CHECK ("ministry_expenses"."currency" in ('USD','EUR','GBP','CAD','AUD','NZD','CHF','ZAR','BRL','MXN','INR','PHP','KES','NGN','GHS','RON')),
	CONSTRAINT "ministry_expense_amount" CHECK ("ministry_expenses"."amount_cents" between 1 and 1000000000000),
	CONSTRAINT "ministry_expense_category" CHECK (length(btrim("ministry_expenses"."category")) between 1 and 80),
	CONSTRAINT "ministry_expense_note" CHECK (length("ministry_expenses"."note") <= 500),
	CONSTRAINT "ministry_expense_version" CHECK ("ministry_expenses"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "ministry_expenses" ADD CONSTRAINT "ministry_expenses_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ministry_expenses" ADD CONSTRAINT "ministry_expenses_tenant_id_campaign_id_campaigns_tenant_id_id_fk" FOREIGN KEY ("tenant_id","campaign_id") REFERENCES "public"."campaigns"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ministry_expenses_idempotency_idx" ON "ministry_expenses" USING btree ("tenant_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "ministry_expenses_spent_idx" ON "ministry_expenses" USING btree ("tenant_id","spent_on","id");--> statement-breakpoint
CREATE INDEX "ministry_expenses_campaign_idx" ON "ministry_expenses" USING btree ("tenant_id","campaign_id","spent_on");--> statement-breakpoint
ALTER TABLE public.ministry_expenses ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.ministry_expenses FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.ministry_expenses FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT ON public.ministry_expenses TO harvest_app;--> statement-breakpoint
GRANT UPDATE (campaign_id, spent_on, category, note, amount_cents, currency, version, voided_at) ON public.ministry_expenses TO harvest_app;--> statement-breakpoint
CREATE POLICY ministry_expenses_finance ON public.ministry_expenses TO harvest_app
  USING (public.giving_can(tenant_id, 'owner_admin'))
  WITH CHECK (public.giving_can(tenant_id, 'owner_admin'));--> statement-breakpoint
CREATE FUNCTION public.guard_ministry_expense() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.version <> 1 OR NEW.voided_at IS NOT NULL THEN
      RAISE EXCEPTION 'invalid expense creation' USING ERRCODE = '23514';
    END IF;
  ELSIF OLD.voided_at IS NOT NULL OR NEW.version <> OLD.version + 1 OR (
    NEW.voided_at IS NOT NULL AND (NEW.campaign_id, NEW.spent_on, NEW.category, NEW.note, NEW.amount_cents, NEW.currency)
      IS DISTINCT FROM (OLD.campaign_id, OLD.spent_on, OLD.category, OLD.note, OLD.amount_cents, OLD.currency)
  ) THEN
    RAISE EXCEPTION 'invalid expense update' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER ministry_expense_guard BEFORE INSERT OR UPDATE ON public.ministry_expenses
  FOR EACH ROW EXECUTE FUNCTION public.guard_ministry_expense();--> statement-breakpoint
REVOKE ALL ON FUNCTION public.guard_ministry_expense() FROM PUBLIC;
