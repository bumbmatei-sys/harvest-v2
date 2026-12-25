-- The cover of a community's public page (/communities/<slug>), for visitors: exactly community_public_picture's rule (0189), with the cover
-- file in place of the picture. Returns the storage object for the server's signed redirect, or null; the key never leaves the server.
CREATE FUNCTION public.community_public_cover(p_slug text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE page jsonb; c record; result jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  page := public.community_public(p_slug, NULL);
  IF page IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.community_resolve_slug', coalesce(p_slug, ''), true);
  SELECT communities.tenant_id, communities.id, communities.cover_file_id INTO c FROM public.communities
    WHERE communities.slug = p_slug AND communities.id = (page->>'id')::uuid AND communities.status = 'published' AND communities.visibility <> 'hidden';
  PERFORM public.community_definer_reset();
  IF c.cover_file_id IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.community_picture_public', c.id::text, true);
  SELECT pg_catalog.jsonb_build_object('id', f.id, 'key', f.key, 'name', f.name, 'mime', f.mime) INTO result FROM public.community_picture_files f
    WHERE f.tenant_id = c.tenant_id AND f.community_id = c.id AND f.id = c.cover_file_id AND f.status = 'ready' AND f.retired_at IS NULL;
  PERFORM public.community_definer_reset();
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_public_cover(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.community_public_cover(text) TO harvest_app;
