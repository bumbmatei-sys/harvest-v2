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
--> statement-breakpoint
-- The account behind a link: in "Download my data", and detached on account deletion. The link itself is the ministry's record of its project, so it
-- stays without a name (the account row stays, so the foreign key's SET NULL never fires). A write that overlaps the deletion is skipped (0282).
DO $$
DECLARE definition text; patched text;
  live text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$;
BEGIN
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.campaign_links FOR SELECT TO %I USING (current_setting('app.account_export', true) = 'on'
    AND created_by = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
  -- Rows the deletion has already detached stay visible to it, as an update must still see the row it wrote.
  EXECUTE format($p$CREATE POLICY account_erase_created_by ON public.campaign_links TO %I
    USING ((created_by = nullif(current_setting('app.user_id', true), '') OR created_by IS NULL) AND %s)
    WITH CHECK (created_by IS NULL AND %s)$p$, current_user, live, live);
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, $a$SELECT 'volunteerRoles'$a$, $a$SELECT 'projectLinks', coalesce(jsonb_agg(x ORDER BY created_at, id), '[]') FROM (
      SELECT l.created_at, l.id, jsonb_build_object('id', l.id, 'ministryId', l.tenant_id, 'projectId', l.campaign_id,
        'kind', CASE WHEN l.course_id IS NOT NULL THEN 'course' WHEN l.file_id IS NOT NULL THEN 'file' WHEN l.doc_id IS NOT NULL THEN 'document'
          WHEN l.article_id IS NOT NULL THEN 'article' WHEN l.form_id IS NOT NULL THEN 'form' ELSE 'person' END, 'createdAt', l.created_at) x
      FROM public.campaign_links l WHERE l.created_by = actor ORDER BY l.created_at, l.id LIMIT cap + 1) q
    UNION ALL
    SELECT 'volunteerRoles'$a$);
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, $a$SELECT 'volunteerRoles'$a$, '')) <> pg_catalog.length($a$SELECT 'volunteerRoles'$a$) OR patched = definition THEN
    RAISE EXCEPTION 'campaign links: expected one export anchor';
  END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.sessions WHERE user_id = actor;', 'UPDATE public.campaign_links SET created_by = NULL WHERE created_by = actor;
  DELETE FROM public.sessions WHERE user_id = actor;');
  IF pg_catalog.length(patched) - pg_catalog.length(definition) <> pg_catalog.length('UPDATE public.campaign_links SET created_by = NULL WHERE created_by = actor;
  ') THEN
    RAISE EXCEPTION 'campaign links: expected one deletion anchor';
  END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
SELECT public.account_guard_table('public.campaign_links', 'created_by');--> statement-breakpoint
-- The back-view from an event: the projects it is in, from campaign_event_links (0116), which the app cannot read. Only for someone who may read
-- projects in this ministry and whom Events shows this event: Events owners/admins, otherwise a published event they can see. Null when not.
CREATE FUNCTION public.event_projects(p_tenant uuid, p_event uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); stored_role text; is_manager boolean; moment timestamptz := statement_timestamp();
  previous_tenant text := current_setting('app.events_tenant', true); previous_community text := current_setting('app.community_definer_tenant', true); result jsonb;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR p_event IS NULL OR p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid THEN RETURN NULL; END IF;
  SELECT w.role_id INTO stored_role FROM public.workspace_members w WHERE w.tenant_id = p_tenant AND w.user_id = actor;
  IF stored_role IS NULL OR public.access_role(p_tenant, actor, 'campaigns', stored_role) NOT IN ('owner', 'admin', 'member', 'viewer') THEN RETURN NULL; END IF;
  is_manager := public.access_role(p_tenant, actor, 'communities', stored_role) IN ('owner', 'admin');
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
  PERFORM 1 FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event
    AND (is_manager OR (e.published_at IS NOT NULL AND e.status = 'published' AND public.events_sources(p_tenant, e.id, actor, moment) <> '{}'::jsonb));
  IF FOUND THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'label', q.name) ORDER BY q.name, q.id), '[]'::jsonb) INTO result FROM (
      SELECT c.id, c.name FROM public.campaign_event_links l JOIN public.campaigns c ON c.tenant_id = l.tenant_id AND c.id = l.campaign_id
      WHERE l.tenant_id = p_tenant AND l.event_id = p_event AND c.archived_at IS NULL ORDER BY c.name, c.id LIMIT 200) q;
  END IF;
  PERFORM set_config('app.events_tenant', coalesce(previous_tenant, ''), true);
  PERFORM set_config('app.community_definer_tenant', coalesce(previous_community, ''), true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.event_projects(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.event_projects(uuid, uuid) TO harvest_app;
