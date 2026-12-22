CREATE TABLE "campaign_links" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"course_id" uuid,
	"file_id" uuid,
	"doc_id" uuid,
	"article_id" uuid,
	"form_id" uuid,
	"contact_id" uuid,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaign_links_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "campaign_links_course" UNIQUE("tenant_id","campaign_id","course_id"),
	CONSTRAINT "campaign_links_file" UNIQUE("tenant_id","campaign_id","file_id"),
	CONSTRAINT "campaign_links_doc" UNIQUE("tenant_id","campaign_id","doc_id"),
	CONSTRAINT "campaign_links_article" UNIQUE("tenant_id","campaign_id","article_id"),
	CONSTRAINT "campaign_links_form" UNIQUE("tenant_id","campaign_id","form_id"),
	CONSTRAINT "campaign_links_contact" UNIQUE("tenant_id","campaign_id","contact_id"),
	CONSTRAINT "campaign_link_one_target" CHECK (num_nonnulls("campaign_links"."course_id", "campaign_links"."file_id", "campaign_links"."doc_id", "campaign_links"."article_id", "campaign_links"."form_id", "campaign_links"."contact_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "campaign_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "campaign_links_tenant_id_campaign_id_campaigns_tenant_id_id_fk" FOREIGN KEY ("tenant_id","campaign_id") REFERENCES "public"."campaigns"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "campaign_links_course_fk" FOREIGN KEY ("tenant_id","course_id") REFERENCES "public"."catalog_items"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "campaign_links_file_fk" FOREIGN KEY ("tenant_id","file_id") REFERENCES "public"."files"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "campaign_links_doc_fk" FOREIGN KEY ("tenant_id","doc_id") REFERENCES "public"."docs"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "campaign_links_article_fk" FOREIGN KEY ("tenant_id","article_id") REFERENCES "public"."blog_posts"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "campaign_links_form_fk" FOREIGN KEY ("tenant_id","form_id") REFERENCES "public"."forms"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "campaign_links_contact_fk" FOREIGN KEY ("tenant_id","contact_id") REFERENCES "public"."contacts"("tenant_id","id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
-- U02-04: project links. FORCE RLS: a link is readable by whoever reads campaigns here and written by whoever writes them. What a link points at keeps
-- its own rules: the server reads each target under that module's permission and row policies, and shows nothing for a target the person may not see.
ALTER TABLE public.campaign_links ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.campaign_links FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.campaign_links FROM PUBLIC;--> statement-breakpoint
CREATE POLICY campaign_links_read ON public.campaign_links FOR SELECT TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = campaign_links.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) IN ('owner', 'admin', 'member', 'viewer')));--> statement-breakpoint
CREATE POLICY campaign_links_create ON public.campaign_links FOR INSERT TO harvest_app
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND created_by = nullif(current_setting('app.user_id', true), '')
    AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = campaign_links.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) IN ('owner', 'admin', 'member')));--> statement-breakpoint
CREATE POLICY campaign_links_remove ON public.campaign_links FOR DELETE TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = campaign_links.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) IN ('owner', 'admin', 'member')));--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.campaign_links TO harvest_app;
--> statement-breakpoint
-- A merge keeps the survivor on every project the merged person was linked to. The helper runs inside the merge (owner), before the source is erased.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY campaign_links_merge ON public.campaign_links TO %I
    USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$p$, current_user);
END $$;--> statement-breakpoint
CREATE FUNCTION public.campaign_links_move_contact(p_tenant uuid, p_target uuid, p_source uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE public.campaign_links l SET contact_id = p_target WHERE l.tenant_id = p_tenant AND l.contact_id = p_source
    AND NOT EXISTS (SELECT 1 FROM public.campaign_links t WHERE t.tenant_id = p_tenant AND t.campaign_id = l.campaign_id AND t.contact_id = p_target);
  DELETE FROM public.campaign_links WHERE tenant_id = p_tenant AND contact_id = p_source;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.campaign_links_move_contact(uuid, uuid, uuid) FROM PUBLIC, harvest_app;--> statement-breakpoint
DO $$
DECLARE def text; updated text;
  needle constant text := 'PERFORM public.erase_contact(p_tenant, p_source);';
  added constant text := 'PERFORM public.campaign_links_move_contact(p_tenant, p_target, p_source); ';
BEGIN
  def := pg_catalog.pg_get_functiondef('public.merge_contacts_before_nl02(uuid,uuid,uuid)'::regprocedure);
  updated := pg_catalog.replace(def, needle, added || needle);
  IF pg_catalog.length(updated) - pg_catalog.length(def) <> pg_catalog.length(added) THEN
    RAISE EXCEPTION 'merge_contacts_before_nl02: expected one contact merge erasure hook';
  END IF;
  EXECUTE updated;
END $$;
