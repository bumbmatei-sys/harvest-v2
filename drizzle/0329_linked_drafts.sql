CREATE TABLE "linked_drafts" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"source_kind" text NOT NULL,
	"source_id" uuid NOT NULL,
	"source_version" integer,
	"source_hash" text NOT NULL,
	"lines" jsonb NOT NULL,
	"kept_hash" text,
	"target_kind" text NOT NULL,
	"target_id" uuid,
	"target_part" uuid,
	"request_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "linked_drafts_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "linked_drafts_request" UNIQUE("tenant_id","request_id"),
	CONSTRAINT "linked_drafts_kinds" CHECK ("linked_drafts"."source_kind" in ('article','event','doc','project') and "linked_drafts"."target_kind" in ('social','newsletter','lesson')
    and "linked_drafts"."source_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "linked_drafts" ADD CONSTRAINT "linked_drafts_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "linked_drafts_source_idx" ON "linked_drafts" USING btree ("tenant_id","source_kind","source_id");--> statement-breakpoint
CREATE INDEX "linked_drafts_target_idx" ON "linked_drafts" USING btree ("tenant_id","target_kind","target_id");
--> statement-breakpoint
-- Ministry rows: the app reads and adds them inside a verified ministry; who may see which draft or source is decided by the owning module on the server.
ALTER TABLE public.linked_drafts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.linked_drafts FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.linked_drafts FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE POLICY linked_drafts_tenant ON public.linked_drafts TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.linked_drafts TO harvest_app;--> statement-breakpoint
-- The row is claimed before the draft is made, then gets the draft's id. Only an unfinished claim can be removed; no source words are stored.
CREATE POLICY linked_drafts_claim_only ON public.linked_drafts AS RESTRICTIVE FOR DELETE TO harvest_app USING (target_id IS NULL);--> statement-breakpoint
GRANT UPDATE (target_id, target_part, source_version, source_hash, lines, kept_hash) ON public.linked_drafts TO harvest_app;
