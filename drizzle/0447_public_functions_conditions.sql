-- Public functions check their own conditions.
--
-- 1. For each table with a public condition there is a view holding that condition, and the functions that run as the owner read the view. The
--    views are in their own schema, which only the owner can reach; they apply row rules as whoever reads, as reading the table does.
CREATE SCHEMA shown;--> statement-breakpoint
REVOKE ALL ON SCHEMA shown FROM PUBLIC;--> statement-breakpoint
CREATE FUNCTION public.ministry_shown(p_tenant uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(current_setting('app.closing_exempt', true), '') = 'on' OR NOT public.ministry_closing(p_tenant)
$$;--> statement-breakpoint
DO $$
DECLARE item record; f record; def text; updated text;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('ministry_profiles', 'false'), ('ministry_profile_fields', 'false'), ('blog_settings', 'false'), ('blog_external_assets', 'false'),
    ('crm_form_addresses', 'false'), ('newsletter_signup_forms', 'false'), ('campaign_response_links', 'false'),
    ('bio_pages', $c$current_setting('app.bio_gallery_cleanup', true) = 'on'$c$),
    ('discover_listings', $c$coalesce(current_setting('app.discover_read', true), '') <> 'on'$c$),
    ('workspace_authors', $c$coalesce(current_setting('app.author_read', true), '') <> 'on'$c$),
    ('workspaces', $c$coalesce(current_setting('app.home_church', true), '') <> 'on'$c$),
    ('workspace_invitations', $c$coalesce(current_setting('app.access_token', true), '') = ''$c$),
    ('social_connections', $c$coalesce(current_setting('app.social_definer', true), '') <> 'on'$c$),
    ('communities', $c$tenant_id::text = current_setting('app.tenant_id', true)
      OR coalesce(current_setting('app.account_export', true), '') = 'on'
      OR public.account_erase_active()
      OR coalesce(current_setting('app.community_member_count', true), '') <> ''
      OR coalesce(current_setting('app.chat_purge', true), '') = 'on'
      OR coalesce(current_setting('app.dm_purge', true), '') = 'on'
      OR coalesce(current_setting('app.community_purge', true), '') <> ''$c$)
  ) AS t(name, otherwise) LOOP
    EXECUTE pg_catalog.format('CREATE VIEW shown.%I WITH (security_invoker = true) AS SELECT * FROM public.%I WHERE %s OR public.ministry_shown(tenant_id)', item.name || '_shown', item.name, item.otherwise);
    EXECUTE pg_catalog.format('REVOKE ALL ON shown.%I FROM PUBLIC', item.name || '_shown');
    -- The functions that run as the owner: definer functions, and the helpers only they may call. Writes (UPDATE, INSERT, DELETE) keep the table.
    FOR f IN SELECT p.oid FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid = p.prolang
      WHERE p.pronamespace = 'public'::regnamespace AND l.lanname IN ('sql', 'plpgsql')
        AND (p.prosecdef OR (p.prorettype <> 'trigger'::regtype AND NOT pg_catalog.has_function_privilege('harvest_app', p.oid, 'EXECUTE')
          AND NOT pg_catalog.has_function_privilege('harvest_worker', p.oid, 'EXECUTE')))
        AND p.prosrc ~* ('\y(from|join)\s+public\.' || item.name || '\y') LOOP
      def := pg_catalog.pg_get_functiondef(f.oid);
      updated := pg_catalog.regexp_replace(def, '\y(delete)(\s+)(from)(\s+)public\.' || item.name || '\y', '\1\2\3\4@kept@', 'gi');
      -- Where the table was named without an alias, its own name stays as the alias, so that `communities.slug` still means it.
      updated := pg_catalog.regexp_replace(updated, '\y(from|join)(\s+)public\.' || item.name || '\y(?!\s+(as\s+)?(?!(where|join|on|left|right|inner|full|cross|group|order|limit|for|union|intersect|except|and|or|returning|using|natural|window|offset|then|loop|into)\y)[a-z_])',
        '\1\2shown.' || item.name || '_shown ' || item.name, 'gi');
      updated := pg_catalog.regexp_replace(updated, '\y(from|join)(\s+)public\.' || item.name || '\y', '\1\2shown.' || item.name || '_shown', 'gi');
      updated := pg_catalog.replace(updated, '@kept@', 'public.' || item.name);
      IF updated <> def THEN EXECUTE updated; END IF;
    END LOOP;
  END LOOP;
END $$;--> statement-breakpoint
-- 2. Photos, a logo and livestream notes: each function states its conditions itself.
CREATE FUNCTION public.live_notes_readable(p_tenant uuid, p_doc uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM public.docs d JOIN public.workspace_members m ON m.tenant_id = d.tenant_id
      AND m.user_id = nullif(current_setting('app.user_id', true), '')
    WHERE d.tenant_id = p_tenant AND d.id = p_doc AND d.kind = 'document' AND d.deleted_at IS NULL
      AND public.docs_rank(public.access_role(m.tenant_id, m.user_id, 'office', m.role_id), d.owner_id = m.user_id, d.visibility, d.ministry_access,
        (SELECT s.role FROM public.doc_shares s WHERE s.tenant_id = d.tenant_id AND s.doc_id = d.id AND s.user_id = m.user_id)) >= 1)
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.live_notes_readable(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE patch record; def text; found integer;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    (1, 'public.blog_public_album(text,text)', $a$WHERE a.tenant_id = blog.tenant_id AND a.post_id = post.id;$a$,
      $a$WHERE a.tenant_id = blog.tenant_id AND a.post_id = post.id AND a.chosen;$a$),
    (2, 'public.blog_public_image(text,uuid)', $a$WHERE a.tenant_id = blog.tenant_id AND a.file_id = p_file)$a$,
      $a$WHERE a.tenant_id = blog.tenant_id AND a.file_id = p_file AND a.chosen AND EXISTS (SELECT FROM public.blog_posts p
        WHERE p.tenant_id = a.tenant_id AND p.id = a.post_id AND p.status = 'published' AND p.harvest_page))$a$),
    (3, 'public.blog_public_image(text,uuid)', $a$AND f.status = 'ready' AND f.mime IN$a$, $a$AND f.status = 'ready' AND NOT f.social_upload AND f.mime IN$a$),
    (4, 'public.ministry_public_profile(uuid,text)', $a$WHERE tenant_id = p_tenant AND visibility = 'public' AND field = p_image;$a$,
      $a$WHERE tenant_id = p_tenant AND visibility = 'public' AND field = p_image
      AND EXISTS (SELECT FROM shown.ministry_profiles_shown p WHERE p.tenant_id = p_tenant AND p.published);$a$),
    (5, 'public.community_live_notes_operate(text,uuid,text,uuid,integer)', $a$NOT EXISTS (SELECT FROM public.docs d WHERE d.tenant_id=scope_tenant AND d.id=selected)$a$,
      $a$NOT public.live_notes_readable(scope_tenant,selected)$a$)
  ) AS t(n, fn, anchor, replacement) ORDER BY n LOOP
    def := pg_catalog.pg_get_functiondef(patch.fn::regprocedure);
    found := (pg_catalog.length(def) - pg_catalog.length(pg_catalog.replace(def, patch.anchor, ''))) / pg_catalog.length(patch.anchor);
    IF found <> 1 THEN RAISE EXCEPTION '0447: patch % expected its anchor once, found %', patch.n, found; END IF;
    EXECUTE pg_catalog.replace(def, patch.anchor, patch.replacement);
  END LOOP;
END $$;
