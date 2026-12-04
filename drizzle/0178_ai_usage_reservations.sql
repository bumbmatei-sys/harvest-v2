CREATE TABLE "ai_usage_reservations" (
	"tenant_id" uuid NOT NULL,
	"owner_id" text,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"attempt" integer NOT NULL,
	"reserved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"day" date GENERATED ALWAYS AS ((timezone('UTC', reserved_at))::date) STORED NOT NULL,
	"month" date GENERATED ALWAYS AS ((date_trunc('month', timezone('UTC', reserved_at)))::date) STORED NOT NULL,
	"estimated_input_tokens" bigint NOT NULL,
	"estimated_output_tokens" bigint NOT NULL,
	"output_token_cap" bigint NOT NULL,
	"input_micro_usd_per_million" bigint NOT NULL,
	"output_micro_usd_per_million" bigint NOT NULL,
	"tool_steps" integer NOT NULL,
	"tool_steps_used" integer DEFAULT 0 NOT NULL,
	"reserved_tokens" bigint NOT NULL,
	"reserved_micro_usd" bigint NOT NULL,
	"status" text DEFAULT 'held' NOT NULL,
	"run_status" text,
	"usage" text,
	"actual_input_tokens" bigint,
	"actual_output_tokens" bigint,
	"charged_tokens" bigint,
	"charged_micro_usd" bigint,
	"settled_at" timestamp with time zone,
	"slot_released_at" timestamp with time zone,
	CONSTRAINT "ai_usage_reservation_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "ai_usage_reservation_attempt_unique" UNIQUE("tenant_id","run_id","attempt"),
	CONSTRAINT "ai_usage_reservation_counts" CHECK ("ai_usage_reservations"."attempt" between 1 and 100 and "ai_usage_reservations"."estimated_input_tokens" >= 0
    and "ai_usage_reservations"."output_token_cap" >= 0 and "ai_usage_reservations"."estimated_output_tokens" >= "ai_usage_reservations"."output_token_cap"
    and "ai_usage_reservations"."input_micro_usd_per_million" >= 0 and "ai_usage_reservations"."output_micro_usd_per_million" >= 0
    and "ai_usage_reservations"."tool_steps" >= 0 and "ai_usage_reservations"."tool_steps_used" between 0 and "ai_usage_reservations"."tool_steps"),
	CONSTRAINT "ai_usage_reservation_reserved" CHECK ("ai_usage_reservations"."reserved_tokens" = "ai_usage_reservations"."estimated_input_tokens" + "ai_usage_reservations"."estimated_output_tokens"
    and "ai_usage_reservations"."reserved_micro_usd" = div("ai_usage_reservations"."estimated_input_tokens"::numeric * "ai_usage_reservations"."input_micro_usd_per_million"
      + "ai_usage_reservations"."estimated_output_tokens"::numeric * "ai_usage_reservations"."output_micro_usd_per_million" + 999999, 1000000)),
	CONSTRAINT "ai_usage_reservation_settlement" CHECK (("ai_usage_reservations"."status" = 'held' and "ai_usage_reservations"."run_status" is null and "ai_usage_reservations"."usage" is null
      and "ai_usage_reservations"."actual_input_tokens" is null and "ai_usage_reservations"."actual_output_tokens" is null and "ai_usage_reservations"."charged_tokens" is null
      and "ai_usage_reservations"."charged_micro_usd" is null and "ai_usage_reservations"."settled_at" is null)
    or ("ai_usage_reservations"."status" = 'settled' and "ai_usage_reservations"."run_status" in ('succeeded', 'failed', 'cancelled') and "ai_usage_reservations"."settled_at" is not null and (
      ("ai_usage_reservations"."usage" = 'reported' and "ai_usage_reservations"."actual_input_tokens" >= 0 and "ai_usage_reservations"."actual_output_tokens" >= 0
        and "ai_usage_reservations"."charged_tokens" = "ai_usage_reservations"."actual_input_tokens" + "ai_usage_reservations"."actual_output_tokens"
        and "ai_usage_reservations"."charged_micro_usd" = div("ai_usage_reservations"."actual_input_tokens"::numeric * "ai_usage_reservations"."input_micro_usd_per_million"
          + "ai_usage_reservations"."actual_output_tokens"::numeric * "ai_usage_reservations"."output_micro_usd_per_million" + 999999, 1000000))
      or ("ai_usage_reservations"."usage" = 'expired_unknown' and "ai_usage_reservations"."actual_input_tokens" is null and "ai_usage_reservations"."actual_output_tokens" is null
        and "ai_usage_reservations"."charged_tokens" = "ai_usage_reservations"."reserved_tokens" and "ai_usage_reservations"."charged_micro_usd" = "ai_usage_reservations"."reserved_micro_usd"
        and "ai_usage_reservations"."settled_at" >= "ai_usage_reservations"."reserved_at" + interval '24 hours'))))
);
--> statement-breakpoint
ALTER TABLE "ai_usage_reservations" ADD CONSTRAINT "ai_usage_reservation_membership_fk" FOREIGN KEY ("tenant_id","owner_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE SET NULL ("owner_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_usage_reservation_person_day_idx" ON "ai_usage_reservations" USING btree ("tenant_id","owner_id","day");--> statement-breakpoint
CREATE INDEX "ai_usage_reservation_ministry_month_idx" ON "ai_usage_reservations" USING btree ("tenant_id","month");--> statement-breakpoint
CREATE INDEX "ai_usage_reservation_active_idx" ON "ai_usage_reservations" USING btree ("tenant_id","reserved_at") WHERE slot_released_at is null;--> statement-breakpoint
-- AI-1c (hand-written). Every owner or admin of the ministry (founder decision, 1 Dec 2026) can read the ministry's content-free
-- reservations so a reservation is checked against the ministry's monthly total; the service returns totals only. A person can
-- insert and settle only their own rows. No DELETE. When a person leaves, the foreign key clears owner_id: their spend stays in
-- the ministry's month without identifying them, so removing and re-adding someone cannot free the monthly cap.
ALTER TABLE public.ai_usage_reservations ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.ai_usage_reservations FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.ai_usage_reservations FROM PUBLIC, harvest_app;--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN EXECUTE 'REVOKE ALL ON public.ai_usage_reservations FROM harvest_worker'; END IF;
END $$;--> statement-breakpoint
CREATE POLICY ai_usage_ministry_read ON public.ai_usage_reservations FOR SELECT TO harvest_app USING (
  tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
  AND EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.tenant_id = ai_usage_reservations.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')
  ));--> statement-breakpoint
CREATE POLICY ai_usage_owner_insert ON public.ai_usage_reservations FOR INSERT TO harvest_app WITH CHECK (
  tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
  AND owner_id = nullif(current_setting('app.user_id', true), '')
  AND EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.tenant_id = ai_usage_reservations.tenant_id AND m.user_id = ai_usage_reservations.owner_id
      AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')
  ));--> statement-breakpoint
-- Settlement and slot release stay possible after the person loses access, so a run that was already reserved can still be settled
-- by its own trusted server path in that person's scope. Reads and new reservations still need a current owner or admin membership.
CREATE POLICY ai_usage_owner_read ON public.ai_usage_reservations FOR SELECT TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND owner_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY ai_usage_owner_update ON public.ai_usage_reservations FOR UPDATE TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND owner_id = nullif(current_setting('app.user_id', true), ''))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND owner_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
GRANT SELECT ON public.ai_usage_reservations TO harvest_app;--> statement-breakpoint
GRANT INSERT (tenant_id, owner_id, run_id, attempt, estimated_input_tokens, estimated_output_tokens, output_token_cap,
  input_micro_usd_per_million, output_micro_usd_per_million, tool_steps, reserved_tokens, reserved_micro_usd) ON public.ai_usage_reservations TO harvest_app;--> statement-breakpoint
GRANT UPDATE (tool_steps_used, status, run_status, usage, actual_input_tokens, actual_output_tokens, charged_tokens, charged_micro_usd,
  settled_at, slot_released_at) ON public.ai_usage_reservations TO harvest_app;--> statement-breakpoint
-- The reservation time and every settlement and release time come from the database clock. A reservation's estimate, price and
-- identity never change; it moves held -> settled once; a tool step is taken one at a time while held; a slot is released once.
CREATE FUNCTION public.guard_ai_usage_reservation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.reserved_at := pg_catalog.now();
    IF NEW.status <> 'held' OR NEW.tool_steps_used <> 0 OR NEW.slot_released_at IS NOT NULL THEN
      RAISE EXCEPTION 'a reservation starts held' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  -- Only the membership foreign key clears owner_id (the app role has no UPDATE on it); nothing sets it again.
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id AND NEW.owner_id IS NOT NULL THEN
    RAISE EXCEPTION 'a reservation does not change hands' USING ERRCODE = '42501';
  END IF;
  IF (NEW.tenant_id, NEW.id, NEW.run_id, NEW.attempt, NEW.reserved_at, NEW.estimated_input_tokens, NEW.estimated_output_tokens,
      NEW.output_token_cap, NEW.input_micro_usd_per_million, NEW.output_micro_usd_per_million, NEW.tool_steps, NEW.reserved_tokens, NEW.reserved_micro_usd)
    IS DISTINCT FROM (OLD.tenant_id, OLD.id, OLD.run_id, OLD.attempt, OLD.reserved_at, OLD.estimated_input_tokens, OLD.estimated_output_tokens,
      OLD.output_token_cap, OLD.input_micro_usd_per_million, OLD.output_micro_usd_per_million, OLD.tool_steps, OLD.reserved_tokens, OLD.reserved_micro_usd) THEN
    RAISE EXCEPTION 'a reservation does not change' USING ERRCODE = '42501';
  END IF;
  IF OLD.slot_released_at IS NOT NULL THEN
    IF NEW.slot_released_at IS DISTINCT FROM OLD.slot_released_at THEN RAISE EXCEPTION 'a slot is released once' USING ERRCODE = '42501'; END IF;
  ELSIF NEW.slot_released_at IS NOT NULL THEN
    NEW.slot_released_at := pg_catalog.clock_timestamp();
  END IF;
  IF OLD.status = 'settled' THEN
    IF (NEW.status, NEW.run_status, NEW.usage, NEW.actual_input_tokens, NEW.actual_output_tokens, NEW.charged_tokens, NEW.charged_micro_usd,
        NEW.settled_at, NEW.tool_steps_used)
      IS DISTINCT FROM (OLD.status, OLD.run_status, OLD.usage, OLD.actual_input_tokens, OLD.actual_output_tokens, OLD.charged_tokens, OLD.charged_micro_usd,
        OLD.settled_at, OLD.tool_steps_used) THEN
      RAISE EXCEPTION 'a settled reservation does not change' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.tool_steps_used <> OLD.tool_steps_used AND (NEW.tool_steps_used <> OLD.tool_steps_used + 1 OR NEW.status <> 'held') THEN
    RAISE EXCEPTION 'tool steps are taken one at a time while held' USING ERRCODE = '42501';
  END IF;
  IF NEW.status = 'settled' THEN
    NEW.settled_at := pg_catalog.clock_timestamp();
  ELSIF NEW.settled_at IS NOT NULL THEN
    RAISE EXCEPTION 'a held reservation has no settlement time' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.guard_ai_usage_reservation() FROM PUBLIC;--> statement-breakpoint
CREATE TRIGGER ai_usage_reservation_guard BEFORE INSERT OR UPDATE ON public.ai_usage_reservations
  FOR EACH ROW EXECUTE FUNCTION public.guard_ai_usage_reservation();
