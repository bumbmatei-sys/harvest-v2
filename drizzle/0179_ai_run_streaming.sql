CREATE TABLE "ai_run_events" (
	"tenant_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"conversation_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"type" text NOT NULL,
	"text" text,
	"code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_run_event_pk" PRIMARY KEY("tenant_id","owner_id","conversation_id","run_id","sequence"),
	CONSTRAINT "ai_run_event_shape" CHECK ("ai_run_events"."sequence" >= 0 and (
    ("ai_run_events"."type" = 'text' and octet_length("ai_run_events"."text") between 1 and 8192 and "ai_run_events"."code" is null)
    or ("ai_run_events"."type" = 'finish' and "ai_run_events"."text" is null and "ai_run_events"."code" is null)
    or ("ai_run_events"."type" = 'error' and "ai_run_events"."text" is null and "ai_run_events"."code" ~ '^[a-z_]{1,40}$')))
);
--> statement-breakpoint
ALTER TABLE "ai_runs" ADD COLUMN "lease_token" uuid;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD COLUMN "lease_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD COLUMN "finished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD COLUMN "cancel_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD COLUMN "error_code" text;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD COLUMN "reply_message_id" uuid;--> statement-breakpoint
ALTER TABLE "ai_run_events" ADD CONSTRAINT "ai_run_event_run_fk" FOREIGN KEY ("tenant_id","owner_id","conversation_id","run_id") REFERENCES "public"."ai_runs"("tenant_id","owner_id","conversation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_run_reply_fk" FOREIGN KEY ("tenant_id","owner_id","conversation_id","reply_message_id") REFERENCES "public"."ai_messages"("tenant_id","owner_id","conversation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_run_error_code" CHECK ("ai_runs"."error_code" is null or "ai_runs"."error_code" ~ '^[a-z_]{1,40}$');--> statement-breakpoint
-- AI-1d (hand-written). Run events carry the same owner-or-admin policy as the rest of the conversation (0169).
ALTER TABLE public.ai_run_events ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.ai_run_events FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.ai_run_events FROM PUBLIC, harvest_app;--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN EXECUTE 'REVOKE ALL ON public.ai_run_events FROM harvest_worker'; END IF;
END $$;--> statement-breakpoint
CREATE POLICY ai_owner ON public.ai_run_events TO harvest_app
  USING (
    tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND owner_id = nullif(current_setting('app.user_id', true), '')
    AND EXISTS (
      SELECT 1 FROM public.workspace_members m
      WHERE m.tenant_id = ai_run_events.tenant_id AND m.user_id = ai_run_events.owner_id
        AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')
    ))
  WITH CHECK (
    tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND owner_id = nullif(current_setting('app.user_id', true), '')
    AND EXISTS (
      SELECT 1 FROM public.workspace_members m
      WHERE m.tenant_id = ai_run_events.tenant_id AND m.user_id = ai_run_events.owner_id
        AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')
    ));--> statement-breakpoint
-- Events are append-only for the app: no UPDATE or DELETE. They go with their run.
GRANT SELECT ON public.ai_run_events TO harvest_app;--> statement-breakpoint
GRANT INSERT (tenant_id, owner_id, conversation_id, run_id, sequence, type, text, code) ON public.ai_run_events TO harvest_app;--> statement-breakpoint
GRANT UPDATE (status, updated_at, lease_token, lease_expires_at, started_at, finished_at, cancel_requested_at, error_code, reply_message_id)
  ON public.ai_runs TO harvest_app;--> statement-breakpoint
-- A run moves queued -> running -> succeeded | failed | cancelled, or queued -> failed | cancelled, once. Its identity never changes,
-- a running run keeps the lease token it was claimed with, a finished run never changes again, and every time comes from the
-- database clock.
CREATE FUNCTION public.guard_ai_run() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'queued' OR NEW.lease_token IS NOT NULL OR NEW.lease_expires_at IS NOT NULL OR NEW.started_at IS NOT NULL
      OR NEW.finished_at IS NOT NULL OR NEW.cancel_requested_at IS NOT NULL OR NEW.error_code IS NOT NULL OR NEW.reply_message_id IS NOT NULL THEN
      RAISE EXCEPTION 'a run starts queued' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.tenant_id, NEW.owner_id, NEW.conversation_id, NEW.id, NEW.message_id, NEW.submission_id, NEW.created_at)
    IS DISTINCT FROM (OLD.tenant_id, OLD.owner_id, OLD.conversation_id, OLD.id, OLD.message_id, OLD.submission_id, OLD.created_at) THEN
    RAISE EXCEPTION 'a run identity does not change' USING ERRCODE = '42501';
  END IF;
  IF OLD.status IN ('succeeded', 'failed', 'cancelled') THEN
    RAISE EXCEPTION 'a finished run does not change' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := pg_catalog.clock_timestamp();
  IF OLD.status = 'queued' AND NEW.status = 'running' THEN
    IF NEW.lease_token IS NULL OR NEW.lease_expires_at IS NULL OR NEW.cancel_requested_at IS NOT NULL
      OR NEW.error_code IS NOT NULL OR NEW.reply_message_id IS NOT NULL OR NEW.finished_at IS NOT NULL THEN
      RAISE EXCEPTION 'a run is claimed with a lease' USING ERRCODE = '42501';
    END IF;
    NEW.started_at := pg_catalog.clock_timestamp();
    RETURN NEW;
  END IF;
  IF OLD.status = 'running' THEN
    IF NEW.lease_token IS DISTINCT FROM OLD.lease_token AND NEW.status = 'running' THEN
      RAISE EXCEPTION 'a running run keeps its lease' USING ERRCODE = '42501';
    END IF;
    IF NEW.started_at IS DISTINCT FROM OLD.started_at THEN RAISE EXCEPTION 'a run starts once' USING ERRCODE = '42501'; END IF;
    IF OLD.cancel_requested_at IS NOT NULL AND NEW.cancel_requested_at IS DISTINCT FROM OLD.cancel_requested_at THEN
      RAISE EXCEPTION 'a cancellation is requested once' USING ERRCODE = '42501';
    ELSIF OLD.cancel_requested_at IS NULL AND NEW.cancel_requested_at IS NOT NULL THEN
      NEW.cancel_requested_at := pg_catalog.clock_timestamp();
    END IF;
    IF NEW.status = 'running' THEN
      IF NEW.error_code IS NOT NULL OR NEW.reply_message_id IS NOT NULL OR NEW.finished_at IS NOT NULL THEN
        RAISE EXCEPTION 'a running run has no outcome' USING ERRCODE = '42501';
      END IF;
      RETURN NEW;
    END IF;
  ELSIF OLD.status = 'queued' THEN
    IF NEW.status = 'queued' THEN RAISE EXCEPTION 'a queued run changes only by starting or ending' USING ERRCODE = '42501'; END IF;
    IF NEW.lease_token IS NOT NULL OR NEW.started_at IS NOT NULL OR NEW.cancel_requested_at IS NOT NULL THEN
      RAISE EXCEPTION 'a queued run ends without a lease' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF (NEW.status = 'succeeded' AND NEW.reply_message_id IS NOT NULL AND NEW.error_code IS NULL AND OLD.status = 'running')
    OR (NEW.status = 'failed' AND NEW.reply_message_id IS NULL AND NEW.error_code IS NOT NULL)
    OR (NEW.status = 'cancelled' AND NEW.reply_message_id IS NULL AND NEW.error_code IS NULL) THEN
    NEW.lease_token := NULL;
    NEW.lease_expires_at := NULL;
    NEW.finished_at := pg_catalog.clock_timestamp();
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'a run cannot change from % to %', OLD.status, NEW.status USING ERRCODE = '42501';
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.guard_ai_run() FROM PUBLIC;--> statement-breakpoint
CREATE TRIGGER ai_run_guard BEFORE INSERT OR UPDATE ON public.ai_runs FOR EACH ROW EXECUTE FUNCTION public.guard_ai_run();--> statement-breakpoint
-- Events append only to an unfinished run, numbered from zero without gaps.
CREATE FUNCTION public.guard_ai_run_event() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE run_status text; next_sequence integer;
BEGIN
  SELECT r.status INTO run_status FROM public.ai_runs r
    WHERE r.tenant_id = NEW.tenant_id AND r.owner_id = NEW.owner_id AND r.conversation_id = NEW.conversation_id AND r.id = NEW.run_id;
  IF run_status IS NULL OR run_status NOT IN ('queued', 'running') THEN
    RAISE EXCEPTION 'events append only to an unfinished run' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(max(e.sequence) + 1, 0) INTO next_sequence FROM public.ai_run_events e
    WHERE e.tenant_id = NEW.tenant_id AND e.owner_id = NEW.owner_id AND e.conversation_id = NEW.conversation_id AND e.run_id = NEW.run_id;
  IF NEW.sequence <> next_sequence THEN RAISE EXCEPTION 'events are numbered without gaps' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.guard_ai_run_event() FROM PUBLIC;--> statement-breakpoint
CREATE TRIGGER ai_run_event_guard BEFORE INSERT ON public.ai_run_events FOR EACH ROW EXECUTE FUNCTION public.guard_ai_run_event();
