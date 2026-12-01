CREATE TABLE "ai_conversations" (
	"tenant_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_conversation_pk" PRIMARY KEY("tenant_id","owner_id","id"),
	CONSTRAINT "ai_conversation_title" CHECK (length(trim("ai_conversations"."title")) between 1 and 120)
);
--> statement-breakpoint
CREATE TABLE "ai_message_parts" (
	"tenant_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"conversation_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_message_part_pk" PRIMARY KEY("tenant_id","owner_id","conversation_id","message_id","position"),
	CONSTRAINT "ai_message_part_position" CHECK ("ai_message_parts"."position" > 0),
	CONSTRAINT "ai_message_part_kind" CHECK ("ai_message_parts"."kind" = 'text'),
	CONSTRAINT "ai_message_part_text" CHECK (octet_length("ai_message_parts"."text") between 1 and 8192)
);
--> statement-breakpoint
CREATE TABLE "ai_messages" (
	"tenant_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"conversation_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"position" integer NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_message_pk" PRIMARY KEY("tenant_id","owner_id","conversation_id","id"),
	CONSTRAINT "ai_message_position_unique" UNIQUE("tenant_id","owner_id","conversation_id","position"),
	CONSTRAINT "ai_message_position" CHECK ("ai_messages"."position" > 0),
	CONSTRAINT "ai_message_role" CHECK ("ai_messages"."role" in ('user', 'assistant'))
);
--> statement-breakpoint
CREATE TABLE "ai_runs" (
	"tenant_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"conversation_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_run_pk" PRIMARY KEY("tenant_id","owner_id","conversation_id","id"),
	CONSTRAINT "ai_run_message_unique" UNIQUE("tenant_id","owner_id","conversation_id","message_id"),
	CONSTRAINT "ai_run_submission_unique" UNIQUE("tenant_id","owner_id","conversation_id","submission_id"),
	CONSTRAINT "ai_run_status" CHECK ("ai_runs"."status" in ('queued', 'running', 'succeeded', 'failed', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "ai_submission_usage" (
	"tenant_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_submission_usage_pk" PRIMARY KEY("tenant_id","owner_id","id")
);
--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversation_membership_fk" FOREIGN KEY ("tenant_id","owner_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_message_parts" ADD CONSTRAINT "ai_message_part_message_fk" FOREIGN KEY ("tenant_id","owner_id","conversation_id","message_id") REFERENCES "public"."ai_messages"("tenant_id","owner_id","conversation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_message_conversation_fk" FOREIGN KEY ("tenant_id","owner_id","conversation_id") REFERENCES "public"."ai_conversations"("tenant_id","owner_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_run_message_fk" FOREIGN KEY ("tenant_id","owner_id","conversation_id","message_id") REFERENCES "public"."ai_messages"("tenant_id","owner_id","conversation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_submission_usage" ADD CONSTRAINT "ai_submission_usage_membership_fk" FOREIGN KEY ("tenant_id","owner_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_conversation_history_idx" ON "ai_conversations" USING btree ("tenant_id","owner_id","updated_at","id");--> statement-breakpoint
CREATE INDEX "ai_submission_usage_recent_idx" ON "ai_submission_usage" USING btree ("tenant_id","owner_id","created_at");
--> statement-breakpoint
-- Each table checks a live owner or admin membership (founder decision, 1 Dec 2026) and both request scopes. Column grants below keep identity,
-- message order, and queued run status immutable to the restricted app role after insertion.
DO $$
DECLARE
  target text;
  owner_scope text;
BEGIN
  FOREACH target IN ARRAY ARRAY['ai_conversations', 'ai_messages', 'ai_message_parts', 'ai_runs', 'ai_submission_usage']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', target);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, harvest_app', target);
    owner_scope := format(
      $policy$
        tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
        AND owner_id = nullif(current_setting('app.user_id', true), '')
        AND EXISTS (
          SELECT 1 FROM public.workspace_members m
          WHERE m.tenant_id = %1$I.tenant_id AND m.user_id = %1$I.owner_id
            AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')
        )
      $policy$, target);
    EXECUTE format('CREATE POLICY ai_owner ON public.%I TO harvest_app USING (%s) WITH CHECK (%s)',
      target, owner_scope, owner_scope);
  END LOOP;
END $$;
--> statement-breakpoint
GRANT SELECT, DELETE ON public.ai_conversations TO harvest_app;
GRANT INSERT (tenant_id, owner_id, title), UPDATE (title, updated_at) ON public.ai_conversations TO harvest_app;
GRANT SELECT ON public.ai_messages, public.ai_message_parts, public.ai_runs TO harvest_app;
GRANT INSERT (tenant_id, owner_id, conversation_id, position, role) ON public.ai_messages TO harvest_app;
GRANT INSERT (tenant_id, owner_id, conversation_id, message_id, position, kind, text) ON public.ai_message_parts TO harvest_app;
GRANT INSERT (tenant_id, owner_id, conversation_id, message_id, submission_id) ON public.ai_runs TO harvest_app;
--> statement-breakpoint
-- Usage rows hold only a timestamp. The app can insert and read them but never delete them, so the hourly limit cannot be reset.
GRANT SELECT ON public.ai_submission_usage TO harvest_app;
GRANT INSERT (tenant_id, owner_id) ON public.ai_submission_usage TO harvest_app;
