-- Starred people (founder decision, 4 Dec 2026: a star toggle on each People row and a Starred chip). Hand-written; the snapshot was generated
-- from src/db/schema.ts. Per person, not per ministry: each member stars only for themselves and never sees anyone else's stars. No personal
-- data beyond the member-to-contact link; no audit row (a personal list preference, like recent_items).
CREATE TABLE "crm_contact_stars" (
	"tenant_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"contact_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crm_contact_stars_tenant_id_user_id_contact_id_pk" PRIMARY KEY("tenant_id","user_id","contact_id")
);
--> statement-breakpoint
-- Leaving the ministry (or deleting the account) removes the member's stars; a deleted contact takes its stars with it.
ALTER TABLE "crm_contact_stars" ADD CONSTRAINT "crm_contact_stars_tenant_id_user_id_workspace_members_tenant_id_user_id_fk" FOREIGN KEY ("tenant_id","user_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_contact_stars" ADD CONSTRAINT "crm_contact_stars_tenant_id_contact_id_contacts_tenant_id_id_fk" FOREIGN KEY ("tenant_id","contact_id") REFERENCES "public"."contacts"("tenant_id","id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "crm_contact_stars_contact_idx" ON "crm_contact_stars" USING btree ("tenant_id","contact_id");--> statement-breakpoint
-- Each person reads, adds and removes only their own stars in the ministry of the transaction. Rows are never updated.
ALTER TABLE public.crm_contact_stars ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.crm_contact_stars FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.crm_contact_stars FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.crm_contact_stars TO harvest_app;--> statement-breakpoint
CREATE POLICY crm_contact_stars_own ON public.crm_contact_stars TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND user_id = nullif(current_setting('app.user_id', true), ''))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
-- Erasing a contact removes it from everyone's stars in the same transaction (erasure rekeys the contact, so both ids are covered), exactly as
-- 0188 does for recent_items. The definer may delete only rows of the ministry named by the setting the trigger function holds for the delete.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY crm_contact_stars_erase ON public.crm_contact_stars FOR DELETE TO %I
    USING (tenant_id::text = nullif(current_setting('app.crm_contact_stars_erase', true), ''))$p$, current_user);
  -- A DELETE with a WHERE clause also needs the rows to be visible, so the same scope gets a matching read policy.
  EXECUTE format($p$CREATE POLICY crm_contact_stars_erase_read ON public.crm_contact_stars FOR SELECT TO %I
    USING (tenant_id::text = nullif(current_setting('app.crm_contact_stars_erase', true), ''))$p$, current_user);
END $$;--> statement-breakpoint
CREATE FUNCTION public.crm_contact_stars_forget_erased() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := current_setting('app.crm_contact_stars_erase', true);
BEGIN
  PERFORM set_config('app.crm_contact_stars_erase', NEW.tenant_id::text, true);
  DELETE FROM public.crm_contact_stars WHERE tenant_id = NEW.tenant_id AND contact_id IN (OLD.id, NEW.id);
  PERFORM set_config('app.crm_contact_stars_erase', coalesce(previous, ''), true);
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.crm_contact_stars_forget_erased() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER crm_contact_stars_forget_erased AFTER UPDATE OF erased_at ON public.contacts
  FOR EACH ROW WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL)
  EXECUTE FUNCTION public.crm_contact_stars_forget_erased();
--> statement-breakpoint
-- The definer entry resets (blog, account and community definers) blank this migration's flag too (0188 pattern). Patched on the live
-- definitions; each must apply exactly once.
DO $$
DECLARE item record; original text; patched text; anchor text := '''app.recent_items_erase''';
  replacement text := anchor || ',''app.crm_contact_stars_erase''';
BEGIN
  FOR item IN SELECT unnest(ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()']) AS signature LOOP
    original := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(original, anchor, replacement);
    IF pg_catalog.length(patched) - pg_catalog.length(original) <> pg_catalog.length(replacement) - pg_catalog.length(anchor) THEN
      RAISE EXCEPTION '0194: expected one reset insertion point in %', item.signature;
    END IF;
    EXECUTE patched;
  END LOOP;
END $$;
