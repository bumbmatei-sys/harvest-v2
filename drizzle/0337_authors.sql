CREATE TABLE "workspace_authors" (
	"tenant_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"shown" boolean DEFAULT false NOT NULL,
	"line" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_authors_tenant_id_user_id_pk" PRIMARY KEY("tenant_id","user_id"),
	CONSTRAINT "workspace_authors_line" CHECK ("workspace_authors"."line" is null or char_length(trim("workspace_authors"."line")) between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "catalog_items" ADD COLUMN "author_user_id" text;--> statement-breakpoint
ALTER TABLE "workspace_authors" ADD CONSTRAINT "workspace_authors_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_authors" ADD CONSTRAINT "workspace_authors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workspace_authors_user_idx" ON "workspace_authors" USING btree ("user_id");
--> statement-breakpoint
-- Authors (course builder). Being shown as an author is the person's own choice, off by default: only the person writes their row, only while a member.
-- Owners and admins (catalog staff) read the rows to choose which author a course or product shows. The public sees an author only through the two
-- definers below, after catalog_access has passed, and only while the person is still shown and still a member. Nothing public carries a user id.
DO $$
DECLARE definition text; patched text; anchor text;
  actor constant text := $a$nullif(current_setting('app.user_id', true), '')$a$;
  reading constant text := $r$current_setting('app.author_read', true) = 'on'$r$;
BEGIN
  ALTER TABLE public.workspace_authors ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.workspace_authors FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON public.workspace_authors FROM PUBLIC, harvest_app;
  GRANT SELECT, INSERT ON public.workspace_authors TO harvest_app;
  GRANT UPDATE (shown, line, updated_at) ON public.workspace_authors TO harvest_app;
  EXECUTE format($p$CREATE POLICY author_own ON public.workspace_authors TO harvest_app, %I USING (user_id = %s)
    WITH CHECK (user_id = %s AND EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = workspace_authors.tenant_id AND m.user_id = workspace_authors.user_id))$p$,
    current_user, actor, actor);
  CREATE POLICY author_staff ON public.workspace_authors FOR SELECT TO harvest_app USING (public.catalog_staff(tenant_id));
  EXECUTE format('CREATE POLICY author_public ON public.workspace_authors FOR SELECT TO %I USING (%s)', current_user, reading);
  EXECUTE format('CREATE POLICY author_public_member ON public.workspace_members FOR SELECT TO %I USING (%s)', current_user, reading);
  EXECUTE format($p$CREATE POLICY author_public_profile ON public.user_profiles FOR SELECT TO %I
    USING (%s AND user_id = nullif(current_setting('app.author_user', true), ''))$p$, current_user, reading);

  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'personalPins',$p$, $p$SELECT 'authorChoices', coalesce(jsonb_agg(to_jsonb(s) - 'user_id'),'[]') FROM public.workspace_authors s WHERE s.user_id = actor
    UNION ALL SELECT 'personalPins',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing authors export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $p$DELETE FROM public.workspace_authors WHERE user_id = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing authors deletion anchor'; END IF;
  EXECUTE patched;

  -- Leaving or being removed takes the yes away in the same moment, so coming back needs a new one. The trigger runs as the owner, and only for the one row it names.
  EXECUTE format($p$CREATE POLICY author_leave ON public.workspace_authors TO %I USING (tenant_id::text || ':' || user_id = nullif(current_setting('app.author_leaving', true), ''))
    WITH CHECK (false)$p$, current_user);
  EXECUTE $f$CREATE FUNCTION public.author_leaves() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $body$
    BEGIN
      PERFORM set_config('app.author_leaving', OLD.tenant_id::text || ':' || OLD.user_id, true);
      DELETE FROM public.workspace_authors WHERE tenant_id = OLD.tenant_id AND user_id = OLD.user_id;
      PERFORM set_config('app.author_leaving', '', true);
      RETURN OLD;
    END $body$ $f$;
  REVOKE ALL ON FUNCTION public.author_leaves() FROM PUBLIC, harvest_app;
  CREATE TRIGGER workspace_members_author_leaves AFTER DELETE ON public.workspace_members FOR EACH ROW EXECUTE FUNCTION public.author_leaves();

  -- The definers' flags are cleared by every scope reset, like the other definer flags.
  anchor := quote_literal('app.access_target') || ',';
  FOREACH definition IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    patched := pg_get_functiondef(definition::regprocedure);
    IF length(patched) - length(replace(patched, anchor, '')) <> length(anchor) THEN RAISE EXCEPTION 'authors: unexpected body of %', definition; END IF;
    EXECUTE replace(patched, anchor, anchor || quote_literal('app.author_read') || ',' || quote_literal('app.author_user') || ',' || quote_literal('app.author_leaving') || ',');
  END LOOP;
END $$;
--> statement-breakpoint
-- The author a published course or product shows, or nothing. catalog_access decides first who may see the item at all.
CREATE FUNCTION public.catalog_author(p_slug text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE chosen_tenant uuid; chosen text; result jsonb;
BEGIN
  IF public.catalog_access(p_slug, 'metadata', NULL::uuid) IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.catalog_slug', p_slug, true);
  SELECT i.tenant_id, i.author_user_id INTO chosen_tenant, chosen FROM public.catalog_items i WHERE i.slug = p_slug;
  PERFORM set_config('app.catalog_slug', '', true);
  IF chosen IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.author_read', 'on', true);
  PERFORM set_config('app.author_user', chosen, true);
  SELECT jsonb_build_object('name', u.name, 'line', a.line, 'bio', p.bio, 'photo', p.photo_hash) INTO result
    FROM public.workspace_authors a
    JOIN public.workspace_members m ON m.tenant_id = a.tenant_id AND m.user_id = a.user_id
    JOIN public.users u ON u.id = a.user_id
    LEFT JOIN public.user_profiles p ON p.user_id = a.user_id
    WHERE a.tenant_id = chosen_tenant AND a.user_id = chosen AND a.shown AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin') AND length(trim(u.name)) > 0;
  PERFORM set_config('app.author_read', '', true);
  PERFORM set_config('app.author_user', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
-- That author's photo, under the same checks.
CREATE FUNCTION public.catalog_author_photo(p_slug text) RETURNS TABLE (mime text, bytes bytea)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE chosen_tenant uuid; chosen text;
BEGIN
  IF public.catalog_access(p_slug, 'metadata', NULL::uuid) IS NULL THEN RETURN; END IF;
  PERFORM set_config('app.catalog_slug', p_slug, true);
  SELECT i.tenant_id, i.author_user_id INTO chosen_tenant, chosen FROM public.catalog_items i WHERE i.slug = p_slug;
  PERFORM set_config('app.catalog_slug', '', true);
  IF chosen IS NULL THEN RETURN; END IF;
  PERFORM set_config('app.author_read', 'on', true);
  PERFORM set_config('app.author_user', chosen, true);
  RETURN QUERY SELECT p.photo_mime, p.photo FROM public.user_profiles p
    WHERE p.user_id = chosen AND p.photo IS NOT NULL AND EXISTS (SELECT 1 FROM public.workspace_authors a
      JOIN public.workspace_members m ON m.tenant_id = a.tenant_id AND m.user_id = a.user_id
      WHERE a.tenant_id = chosen_tenant AND a.user_id = chosen AND a.shown AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin'));
  PERFORM set_config('app.author_read', '', true);
  PERFORM set_config('app.author_user', '', true);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_author(text), public.catalog_author_photo(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_author(text), public.catalog_author_photo(text) TO harvest_app;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.blog_scope_clear() FROM PUBLIC, harvest_app;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.account_self_reset() FROM PUBLIC, harvest_app;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_definer_reset() FROM PUBLIC, harvest_app;
--> statement-breakpoint
-- No new rows for a deleted account (0282).
SELECT public.account_guard_table('public.workspace_authors', 'user_id');
--> statement-breakpoint
-- The author's published, listed courses and products in the same ministry, for that author's page. Reached only through one item the viewer may
-- already see and only while that item shows the author; no user id goes in or out.
CREATE FUNCTION public.catalog_author_items(p_slug text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE chosen_tenant uuid; chosen text; result jsonb;
BEGIN
  IF public.catalog_author(p_slug) IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.catalog_slug', p_slug, true);
  SELECT i.tenant_id, i.author_user_id INTO chosen_tenant, chosen FROM public.catalog_items i WHERE i.slug = p_slug;
  PERFORM set_config('app.catalog_slug', '', true);
  PERFORM set_config('app.catalog_tenant', chosen_tenant::text, true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('slug', i.slug, 'kind', i.kind, 'title', i.title, 'summary', i.summary, 'hasCover', i.cover_file_id IS NOT NULL)
    ORDER BY i.title), '[]'::jsonb) INTO result
    FROM public.catalog_items i WHERE i.tenant_id = chosen_tenant AND i.author_user_id = chosen AND i.state = 'published' AND i.visibility IN ('listed', 'public');
  PERFORM set_config('app.catalog_tenant', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_author_items(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_author_items(text) TO harvest_app;
