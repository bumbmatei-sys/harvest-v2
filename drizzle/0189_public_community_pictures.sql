ALTER TABLE "recent_items" DROP CONSTRAINT "recent_item_kind";--> statement-breakpoint
ALTER TABLE "recent_items" ADD CONSTRAINT "recent_item_kind" CHECK ("recent_items"."kind" in ('doc','contact','campaign','community','article','form','product'));--> statement-breakpoint
-- Public community pictures (founder, 4 Dec): the picture also shows on the public community page and on Discover cards. The owner role (definers)
-- may read a picture file only for the communities the flag names, and only while the definer that set it runs. No harvest_app policy reads the flag.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY community_picture_public_read ON public.community_picture_files FOR SELECT TO %I
    USING (community_id::text = ANY (string_to_array(nullif(current_setting('app.community_picture_public', true), ''), ',')))$p$, current_user);
END $$;--> statement-breakpoint
-- The picture of a community's public page (/communities/<slug>): exactly the page's own rule without an invitation (published, not hidden, not paused
-- by Harvest; community_public applies it), then a ready, unretired picture file of that same community and ministry. Returns the storage object for
-- the server's signed redirect, or null; the key never leaves the server.
CREATE FUNCTION public.community_public_picture(p_slug text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE page jsonb; c record; result jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  page := public.community_public(p_slug, NULL);
  IF page IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.community_resolve_slug', coalesce(p_slug, ''), true);
  SELECT communities.tenant_id, communities.id, communities.picture_file_id INTO c FROM public.communities
    WHERE communities.slug = p_slug AND communities.id = (page->>'id')::uuid AND communities.status = 'published' AND communities.visibility <> 'hidden';
  PERFORM public.community_definer_reset();
  IF c.picture_file_id IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.community_picture_public', c.id::text, true);
  SELECT pg_catalog.jsonb_build_object('id', f.id, 'key', f.key, 'name', f.name, 'mime', f.mime) INTO result FROM public.community_picture_files f
    WHERE f.tenant_id = c.tenant_id AND f.community_id = c.id AND f.id = c.picture_file_id AND f.status = 'ready' AND f.retired_at IS NULL;
  PERFORM public.community_definer_reset();
  RETURN result;
END $$;--> statement-breakpoint
-- The pictures of Discover cards: for the given community ids, only listings Discover shows (published, listed, owner opt-in: the projection row;
-- approved by the platform for exactly the current public fields, which include the picture; ministry not suspended; not paused by Harvest), each
-- with a ready, unretired picture of that community. Returns {community id: file id}; never a key, a tenant or a private community.
CREATE FUNCTION public.discover_community_pictures(p_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE ids uuid[] := coalesce(p_ids, ARRAY[]::uuid[]); result jsonb;
BEGIN
  IF cardinality(ids) > 100 THEN ids := ids[1:100]; END IF;
  PERFORM public.community_definer_reset();
  IF cardinality(ids) = 0 THEN RETURN '{}'::jsonb; END IF;
  PERFORM set_config('app.discover_read', 'on', true);
  PERFORM set_config('app.community_resolve_ids', array_to_string(ids, ','), true);
  PERFORM set_config('app.community_picture_public', array_to_string(ids, ','), true);
  SELECT coalesce(jsonb_object_agg(c.id, f.id), '{}'::jsonb) INTO result FROM public.discover_listings d
    JOIN public.discover_controls ctl ON (ctl.tenant_id, ctl.resource_type, ctl.resource_id) = (d.tenant_id, d.resource_type, d.resource_id)
    LEFT JOIN public.discover_ministry_standing s ON s.tenant_id = d.tenant_id
    JOIN public.communities c ON c.tenant_id = d.tenant_id AND c.id = d.resource_id
    JOIN public.community_picture_files f ON f.tenant_id = c.tenant_id AND f.community_id = c.id AND f.id = c.picture_file_id
    WHERE d.resource_type = 'community' AND d.resource_id = ANY (ids) AND ctl.review_state = 'approved' AND ctl.reviewed_hash IS NOT NULL
      AND ctl.reviewed_hash = d.content_hash AND coalesce(s.suspended, false) = false AND NOT public.community_harvest_hidden(c.id)
      AND c.status = 'published' AND c.visibility = 'listed' AND c.discover_opt_in AND f.status = 'ready' AND f.retired_at IS NULL;
  PERFORM public.community_definer_reset();
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_public_picture(text), public.discover_community_pictures(uuid[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.community_public_picture(text), public.discover_community_pictures(uuid[]) TO harvest_app;--> statement-breakpoint
-- The definer entry resets (blog, account and community definers) blank this migration's flag too. Patched on the live definitions; each must apply
-- exactly once.
DO $$
DECLARE item record; original text; patched text; anchor text := '''app.recent_items_erase''';
  replacement text := anchor || ',''app.community_picture_public''';
BEGIN
  FOR item IN SELECT unnest(ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()']) AS signature LOOP
    original := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(original, anchor, replacement);
    IF pg_catalog.length(patched) - pg_catalog.length(original) <> pg_catalog.length(replacement) - pg_catalog.length(anchor) THEN
      RAISE EXCEPTION '0189: expected one reset insertion point in %', item.signature;
    END IF;
    EXECUTE patched;
  END LOOP;
END $$;
