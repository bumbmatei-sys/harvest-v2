CREATE TABLE "linked_drafts" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"source_kind" text NOT NULL,
	"source_id" uuid NOT NULL,
	"source_version" integer,
	"source_hash" text NOT NULL,
	"source_text" jsonb NOT NULL,
	"kept_hash" text,
	"undo" jsonb,
	"target_kind" text NOT NULL,
	"target_id" uuid NOT NULL,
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
GRANT SELECT, INSERT ON public.linked_drafts TO harvest_app;--> statement-breakpoint
-- What a draft was made of never moves; only the words it was last compared with and the one step of Undo.
GRANT UPDATE (source_version, source_hash, source_text, kept_hash, undo) ON public.linked_drafts TO harvest_app;
