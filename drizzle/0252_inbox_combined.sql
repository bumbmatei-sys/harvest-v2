CREATE TABLE "inbox_conversations" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"source_ref" text NOT NULL,
	"owner_user_id" text,
	"channel" text NOT NULL,
	"kind" text NOT NULL,
	"subject" text,
	"preview" text,
	"last_activity_at" timestamp with time zone,
	"contact_id" uuid,
	"social_item_id" uuid,
	"office_connection_id" uuid,
	"support_community_id" uuid,
	"support_member_id" text,
	"bio_message_id" uuid,
	"status" text DEFAULT 'open' NOT NULL,
	"assignee_id" text,
	"snoozed_until" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inbox_conversations_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "inbox_conversation_shape" CHECK ("inbox_conversations"."source" in ('email','social','support','form','team') and "inbox_conversations"."channel" in ('email','social','harvest','community','team')
    and "inbox_conversations"."status" in ('open','done') and "inbox_conversations"."version" > 0 and length("inbox_conversations"."source_ref") between 1 and 200 and length("inbox_conversations"."kind") between 1 and 40
    and ("inbox_conversations"."subject" is null or length("inbox_conversations"."subject") <= 200) and ("inbox_conversations"."preview" is null or length("inbox_conversations"."preview") <= 160)),
	CONSTRAINT "inbox_conversation_source_pointer" CHECK (
    ("inbox_conversations"."source" = 'social' and "inbox_conversations"."social_item_id" is not null and "inbox_conversations"."office_connection_id" is null and "inbox_conversations"."support_community_id" is null and "inbox_conversations"."bio_message_id" is null and "inbox_conversations"."owner_user_id" is null
      and "inbox_conversations"."status" = 'open' and "inbox_conversations"."assignee_id" is null and "inbox_conversations"."snoozed_until" is null)
    or ("inbox_conversations"."source" = 'email' and "inbox_conversations"."office_connection_id" is not null and "inbox_conversations"."owner_user_id" is not null and "inbox_conversations"."social_item_id" is null and "inbox_conversations"."support_community_id" is null and "inbox_conversations"."bio_message_id" is null
      and ("inbox_conversations"."assignee_id" is null or "inbox_conversations"."assignee_id" = "inbox_conversations"."owner_user_id"))
    or ("inbox_conversations"."source" = 'support' and "inbox_conversations"."support_community_id" is not null and "inbox_conversations"."support_member_id" is not null and "inbox_conversations"."social_item_id" is null and "inbox_conversations"."office_connection_id" is null and "inbox_conversations"."bio_message_id" is null and "inbox_conversations"."owner_user_id" is null)
    or ("inbox_conversations"."source" = 'form' and "inbox_conversations"."bio_message_id" is not null and "inbox_conversations"."social_item_id" is null and "inbox_conversations"."office_connection_id" is null and "inbox_conversations"."support_community_id" is null and "inbox_conversations"."owner_user_id" is null)
    or ("inbox_conversations"."source" = 'team' and "inbox_conversations"."social_item_id" is null and "inbox_conversations"."office_connection_id" is null and "inbox_conversations"."support_community_id" is null and "inbox_conversations"."bio_message_id" is null and "inbox_conversations"."owner_user_id" is null))
);
--> statement-breakpoint
CREATE TABLE "inbox_drafts" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"conversation_id" uuid,
	"mode" text NOT NULL,
	"channel" text,
	"recipient" text,
	"subject" text,
	"body" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "inbox_drafts_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "inbox_draft_shape" CHECK ("inbox_drafts"."mode" in ('public','private','email','team','community','note','compose') and length("inbox_drafts"."body") <= 5000 and "inbox_drafts"."version" > 0
    and ("inbox_drafts"."recipient" is null or length("inbox_drafts"."recipient") <= 254) and ("inbox_drafts"."subject" is null or length("inbox_drafts"."subject") <= 200) and ("inbox_drafts"."channel" is null or length("inbox_drafts"."channel") <= 40)
    and (("inbox_drafts"."mode" = 'compose') = ("inbox_drafts"."conversation_id" is null)))
);
--> statement-breakpoint
CREATE TABLE "inbox_notes" (
	"tenant_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"author_id" text NOT NULL,
	"note" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inbox_notes_tenant_id_conversation_id_id_pk" PRIMARY KEY("tenant_id","conversation_id","id"),
	CONSTRAINT "inbox_note_shape" CHECK (length(trim("inbox_notes"."note")) between 1 and 5000 and "inbox_notes"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "inbox_user_state" (
	"tenant_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"starred" boolean DEFAULT false NOT NULL,
	"read_through" timestamp with time zone,
	"marked_unread" boolean DEFAULT false NOT NULL,
	CONSTRAINT "inbox_user_state_tenant_id_conversation_id_user_id_pk" PRIMARY KEY("tenant_id","conversation_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "inbox_conversations" ADD CONSTRAINT "inbox_conversations_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_conversations" ADD CONSTRAINT "inbox_conversation_social_fk" FOREIGN KEY ("tenant_id","social_item_id") REFERENCES "public"."social_inbox_items"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_conversations" ADD CONSTRAINT "inbox_conversation_mailbox_fk" FOREIGN KEY ("tenant_id","owner_user_id","office_connection_id") REFERENCES "public"."office_connections"("tenant_id","owner_user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_conversations" ADD CONSTRAINT "inbox_conversation_support_fk" FOREIGN KEY ("tenant_id","support_community_id","support_member_id") REFERENCES "public"."community_support_threads"("tenant_id","community_id","member_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_conversations" ADD CONSTRAINT "inbox_conversation_bio_fk" FOREIGN KEY ("tenant_id","bio_message_id") REFERENCES "public"."bio_messages"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_conversations" ADD CONSTRAINT "inbox_conversation_contact_fk" FOREIGN KEY ("tenant_id","contact_id") REFERENCES "public"."contacts"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_conversations" ADD CONSTRAINT "inbox_conversation_assignee_fk" FOREIGN KEY ("tenant_id","assignee_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_drafts" ADD CONSTRAINT "inbox_draft_conversation_fk" FOREIGN KEY ("tenant_id","conversation_id") REFERENCES "public"."inbox_conversations"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_drafts" ADD CONSTRAINT "inbox_draft_user_fk" FOREIGN KEY ("tenant_id","user_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_notes" ADD CONSTRAINT "inbox_notes_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_notes" ADD CONSTRAINT "inbox_note_conversation_fk" FOREIGN KEY ("tenant_id","conversation_id") REFERENCES "public"."inbox_conversations"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_user_state" ADD CONSTRAINT "inbox_user_state_conversation_fk" FOREIGN KEY ("tenant_id","conversation_id") REFERENCES "public"."inbox_conversations"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_user_state" ADD CONSTRAINT "inbox_user_state_user_fk" FOREIGN KEY ("tenant_id","user_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inbox_conversation_identity" ON "inbox_conversations" USING btree ("tenant_id","source","source_ref");--> statement-breakpoint
CREATE INDEX "inbox_conversation_activity_idx" ON "inbox_conversations" USING btree ("tenant_id","last_activity_at","id");--> statement-breakpoint
CREATE INDEX "inbox_conversation_owner_idx" ON "inbox_conversations" USING btree ("tenant_id","owner_user_id") WHERE "inbox_conversations"."owner_user_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "inbox_draft_conversation" ON "inbox_drafts" USING btree ("tenant_id","user_id","conversation_id","mode") WHERE "inbox_drafts"."conversation_id" is not null;--> statement-breakpoint
-- Combined inbox access. Owners and admins of the ministry, as for the social inbox. A personal mailbox row (owner_user_id set) is visible to that owner alone.
CREATE FUNCTION public.inbox_can(p_tenant uuid, p_owner text, p_source text DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_tenant = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND (p_owner IS NULL OR p_owner = nullif(current_setting('app.user_id', true), ''))
    AND EXISTS (
      SELECT 1 FROM public.workspace_members m
      WHERE m.tenant_id = p_tenant AND m.user_id = nullif(current_setting('app.user_id', true), '')
        -- Each source keeps the access rule of its own module: a mailbox row is its owner's alone, a link-in-bio message needs Website, a community support thread needs Communities.
        AND public.access_role(m.tenant_id, m.user_id, CASE p_source WHEN 'form' THEN 'website' WHEN 'support' THEN 'communities' ELSE 'social' END, m.role_id) IN ('owner', 'admin')
    )
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.inbox_can(uuid, text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.inbox_can(uuid, text, text) TO harvest_app;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['inbox_conversations','inbox_user_state','inbox_notes','inbox_drafts'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
  CREATE POLICY inbox_access ON public.inbox_conversations TO harvest_app
    USING (public.inbox_can(tenant_id, owner_user_id, source)) WITH CHECK (public.inbox_can(tenant_id, owner_user_id, source));
  -- Rows that hang off a conversation are only reachable when that conversation is visible to the caller (the subquery runs under the same policy).
  CREATE POLICY inbox_access ON public.inbox_user_state TO harvest_app
    USING (public.inbox_can(tenant_id, null) AND user_id = nullif(current_setting('app.user_id', true), '')
      AND EXISTS (SELECT 1 FROM public.inbox_conversations c WHERE c.tenant_id = inbox_user_state.tenant_id AND c.id = inbox_user_state.conversation_id))
    WITH CHECK (public.inbox_can(tenant_id, null) AND user_id = nullif(current_setting('app.user_id', true), '')
      AND EXISTS (SELECT 1 FROM public.inbox_conversations c WHERE c.tenant_id = inbox_user_state.tenant_id AND c.id = inbox_user_state.conversation_id));
  CREATE POLICY inbox_access ON public.inbox_drafts TO harvest_app
    USING (public.inbox_can(tenant_id, null) AND user_id = nullif(current_setting('app.user_id', true), ''))
    WITH CHECK (public.inbox_can(tenant_id, null) AND user_id = nullif(current_setting('app.user_id', true), '')
      AND (conversation_id IS NULL OR EXISTS (SELECT 1 FROM public.inbox_conversations c WHERE c.tenant_id = inbox_drafts.tenant_id AND c.id = inbox_drafts.conversation_id)));
  CREATE POLICY inbox_read ON public.inbox_notes FOR SELECT TO harvest_app
    USING (public.inbox_can(tenant_id, null)
      AND EXISTS (SELECT 1 FROM public.inbox_conversations c WHERE c.tenant_id = inbox_notes.tenant_id AND c.id = inbox_notes.conversation_id));
  CREATE POLICY inbox_note_insert ON public.inbox_notes FOR INSERT TO harvest_app
    WITH CHECK (public.inbox_can(tenant_id, null) AND author_id = nullif(current_setting('app.user_id', true), '')
      AND EXISTS (SELECT 1 FROM public.inbox_conversations c WHERE c.tenant_id = inbox_notes.tenant_id AND c.id = inbox_notes.conversation_id));
  CREATE POLICY inbox_note_change ON public.inbox_notes FOR UPDATE TO harvest_app
    USING (public.inbox_can(tenant_id, null) AND author_id = nullif(current_setting('app.user_id', true), ''))
    WITH CHECK (public.inbox_can(tenant_id, null) AND author_id = nullif(current_setting('app.user_id', true), ''));
  CREATE POLICY inbox_note_delete ON public.inbox_notes FOR DELETE TO harvest_app
    USING (public.inbox_can(tenant_id, null) AND author_id = nullif(current_setting('app.user_id', true), ''));
END $$;
--> statement-breakpoint
-- Internal notes never belong to a social conversation: those keep theirs in social_inbox_notes.
CREATE FUNCTION public.inbox_note_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.inbox_conversations c WHERE c.tenant_id = NEW.tenant_id AND c.id = NEW.conversation_id AND c.source = 'social') THEN
    RAISE EXCEPTION 'social conversations keep notes in social_inbox_notes' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER inbox_note_guard BEFORE INSERT ON public.inbox_notes FOR EACH ROW EXECUTE FUNCTION public.inbox_note_guard();
--> statement-breakpoint
GRANT SELECT ON public.inbox_conversations, public.inbox_user_state, public.inbox_notes, public.inbox_drafts TO harvest_app;
--> statement-breakpoint
GRANT INSERT (tenant_id, source, source_ref, owner_user_id, channel, kind, subject, preview, last_activity_at, contact_id, social_item_id, office_connection_id, support_community_id, support_member_id, bio_message_id, status) ON public.inbox_conversations TO harvest_app;
--> statement-breakpoint
GRANT UPDATE (subject, preview, last_activity_at, contact_id, status, assignee_id, snoozed_until, version) ON public.inbox_conversations TO harvest_app;
--> statement-breakpoint
GRANT INSERT, UPDATE, DELETE ON public.inbox_user_state, public.inbox_drafts TO harvest_app;
--> statement-breakpoint
GRANT INSERT (tenant_id, conversation_id, id, author_id, note, version, created_at) ON public.inbox_notes TO harvest_app;
--> statement-breakpoint
GRANT UPDATE (note, version) ON public.inbox_notes TO harvest_app;
--> statement-breakpoint
GRANT DELETE ON public.inbox_notes TO harvest_app;
--> statement-breakpoint
-- "Download my data": the person's own inbox drafts, the internal notes they wrote, and the index rows for their own mailbox (subject and preview only).
-- Existing keys are untouched; three keys are added. The definer reads them through export-only policies scoped to the verified caller.
DO $$
DECLARE
  scope text := $s$current_setting('app.account_export', true) = 'on'$s$;
  actor text := $s$nullif(current_setting('app.user_id', true), '')$s$;
  definition text := pg_get_functiondef('public.account_export()'::regprocedure);
  anchor text := $a$SELECT 'access', coalesce($a$;
  patched text;
BEGIN
  EXECUTE format('CREATE POLICY export_personal_entry ON public.inbox_drafts FOR SELECT TO %I USING (%s AND user_id = %s)', current_user, scope, actor);
  EXECUTE format('CREATE POLICY export_personal_entry ON public.inbox_notes FOR SELECT TO %I USING (%s AND author_id = %s)', current_user, scope, actor);
  EXECUTE format('CREATE POLICY export_personal_entry ON public.inbox_conversations FOR SELECT TO %I USING (%s AND owner_user_id = %s)', current_user, scope, actor);
  IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN RAISE EXCEPTION 'expected one access export anchor'; END IF;
  patched := replace(definition, anchor, $p$SELECT 'inboxDrafts', coalesce(pg_catalog.jsonb_agg(x ORDER BY x->>'updatedAt'), '[]') FROM (SELECT pg_catalog.jsonb_build_object('mode', d.mode,
      'channel', d.channel, 'recipient', d.recipient, 'subject', d.subject, 'body', d.body, 'updatedAt', d.updated_at) x
      FROM public.inbox_drafts d WHERE d.user_id = actor ORDER BY d.updated_at LIMIT cap + 1) q
    UNION ALL
    SELECT 'inboxNotes', coalesce(pg_catalog.jsonb_agg(x ORDER BY x->>'createdAt'), '[]') FROM (SELECT pg_catalog.jsonb_build_object('note', n.note, 'createdAt', n.created_at) x
      FROM public.inbox_notes n WHERE n.author_id = actor ORDER BY n.created_at LIMIT cap + 1) q
    UNION ALL
    SELECT 'inboxMailIndex', coalesce(pg_catalog.jsonb_agg(x ORDER BY x->>'lastActivityAt'), '[]') FROM (SELECT pg_catalog.jsonb_build_object('subject', c.subject,
      'preview', c.preview, 'status', c.status, 'lastActivityAt', c.last_activity_at) x
      FROM public.inbox_conversations c WHERE c.owner_user_id = actor ORDER BY c.last_activity_at LIMIT cap + 1) q
    UNION ALL
    $p$ || anchor);
  EXECUTE patched;
END $$;
