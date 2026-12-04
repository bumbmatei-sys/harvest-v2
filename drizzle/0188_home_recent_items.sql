CREATE TABLE "community_picture_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"community_id" uuid NOT NULL,
	"uploader_id" text,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"checksum" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_picture_files_key_unique" UNIQUE("key"),
	CONSTRAINT "community_picture_file_mime" CHECK ("community_picture_files"."mime" in ('image/jpeg','image/png','image/webp')),
	CONSTRAINT "community_picture_file_name" CHECK (length(btrim("community_picture_files"."name")) between 1 and 200),
	CONSTRAINT "community_picture_file_size" CHECK ("community_picture_files"."size" between 1 and 10485760),
	CONSTRAINT "community_picture_file_checksum" CHECK ("community_picture_files"."checksum" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "community_picture_file_status" CHECK ("community_picture_files"."status" in ('pending','uploaded','quarantined','ready')),
	CONSTRAINT "community_picture_file_key" CHECK ("community_picture_files"."key" = 'workspaces/' || "community_picture_files"."tenant_id"::text || '/communities/' || "community_picture_files"."community_id"::text || '/picture/' || "community_picture_files"."id"::text)
);
--> statement-breakpoint
CREATE TABLE "recent_items" (
	"tenant_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"item_id" uuid NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recent_items_tenant_id_user_id_kind_item_id_pk" PRIMARY KEY("tenant_id","user_id","kind","item_id"),
	CONSTRAINT "recent_item_kind" CHECK ("recent_items"."kind" in ('doc','contact','campaign','community'))
);
--> statement-breakpoint
ALTER TABLE "communities" ADD COLUMN "picture_file_id" uuid;--> statement-breakpoint
ALTER TABLE "community_picture_files" ADD CONSTRAINT "community_picture_files_uploader_id_users_id_fk" FOREIGN KEY ("uploader_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_picture_files" ADD CONSTRAINT "community_picture_files_tenant_id_community_id_communities_tenant_id_id_fk" FOREIGN KEY ("tenant_id","community_id") REFERENCES "public"."communities"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recent_items" ADD CONSTRAINT "recent_items_tenant_id_user_id_workspace_members_tenant_id_user_id_fk" FOREIGN KEY ("tenant_id","user_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_picture_files_parent" ON "community_picture_files" USING btree ("tenant_id","community_id");--> statement-breakpoint
CREATE INDEX "recent_items_latest_idx" ON "recent_items" USING btree ("tenant_id","user_id","opened_at");--> statement-breakpoint
ALTER TABLE "communities" ADD CONSTRAINT "communities_picture_file_id_community_picture_files_id_fk" FOREIGN KEY ("picture_file_id") REFERENCES "public"."community_picture_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Community pictures: staff of the ministry only (the community pages' own read and manage checks run in the service, as for communities).
ALTER TABLE public.community_picture_files ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.community_picture_files FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.community_picture_files FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT ON public.community_picture_files TO harvest_app;--> statement-breakpoint
GRANT UPDATE (status, retired_at) ON public.community_picture_files TO harvest_app;--> statement-breakpoint
CREATE POLICY community_picture_files_staff ON public.community_picture_files TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
-- A picture must be a ready, unretired upload of the same community, on insert as on update (a new community has no upload yet, so it starts
-- without a picture).
CREATE FUNCTION public.community_picture_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.picture_file_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.picture_file_id IS NOT DISTINCT FROM OLD.picture_file_id THEN RETURN NEW; END IF;
  END IF;
  IF NOT EXISTS (
    SELECT FROM public.community_picture_files f WHERE f.id = NEW.picture_file_id AND f.tenant_id = NEW.tenant_id
      AND f.community_id = NEW.id AND f.status = 'ready' AND f.retired_at IS NULL) THEN
    RAISE EXCEPTION 'community picture must be a ready upload of this community' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER community_picture_guard BEFORE INSERT OR UPDATE OF picture_file_id ON public.communities
  FOR EACH ROW EXECUTE FUNCTION public.community_picture_guard();--> statement-breakpoint
-- Recently opened: each person reads and writes only their own rows in the ministry of the transaction.
ALTER TABLE public.recent_items ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.recent_items FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.recent_items FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.recent_items TO harvest_app;--> statement-breakpoint
GRANT UPDATE (opened_at) ON public.recent_items TO harvest_app;--> statement-breakpoint
CREATE POLICY recent_items_own ON public.recent_items TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND user_id = nullif(current_setting('app.user_id', true), ''))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
-- Erasing a contact removes it from everyone's Recently opened in the same transaction (erasure rekeys the contact, so both ids are covered).
-- The definer may delete only contact rows of the ministry named by the setting the trigger function holds for the length of the delete.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY recent_items_erase ON public.recent_items FOR DELETE TO %I
    USING (kind = 'contact' AND tenant_id::text = nullif(current_setting('app.recent_items_erase', true), ''))$p$, current_user);
  -- A DELETE with a WHERE clause also needs the rows to be visible, so the same scope gets a matching read policy.
  EXECUTE format($p$CREATE POLICY recent_items_erase_read ON public.recent_items FOR SELECT TO %I
    USING (kind = 'contact' AND tenant_id::text = nullif(current_setting('app.recent_items_erase', true), ''))$p$, current_user);
END $$;--> statement-breakpoint
CREATE FUNCTION public.recent_items_forget_erased_contact() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := current_setting('app.recent_items_erase', true);
BEGIN
  PERFORM set_config('app.recent_items_erase', NEW.tenant_id::text, true);
  DELETE FROM public.recent_items WHERE tenant_id = NEW.tenant_id AND kind = 'contact' AND item_id IN (OLD.id, NEW.id);
  PERFORM set_config('app.recent_items_erase', coalesce(previous, ''), true);
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.recent_items_forget_erased_contact() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER recent_items_forget_erased_contact AFTER UPDATE OF erased_at ON public.contacts
  FOR EACH ROW WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL)
  EXECUTE FUNCTION public.recent_items_forget_erased_contact();
--> statement-breakpoint
-- The definer entry resets (blog, account and community definers) blank this migration's flag too. Patched on the live definitions; each must
-- apply exactly once.
DO $$
DECLARE item record; original text; patched text; anchor text := '''app.church_directory_staff''';
  replacement text := anchor || ',''app.recent_items_erase''';
BEGIN
  FOR item IN SELECT unnest(ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()']) AS signature LOOP
    original := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(original, anchor, replacement);
    IF pg_catalog.length(patched) - pg_catalog.length(original) <> pg_catalog.length(replacement) - pg_catalog.length(anchor) THEN
      RAISE EXCEPTION '0186: expected one reset insertion point in %', item.signature;
    END IF;
    EXECUTE patched;
  END LOOP;
END $$;