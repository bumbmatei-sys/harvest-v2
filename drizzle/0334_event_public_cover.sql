-- The cover of a public event, readable signed out (founder, 23 Dec 2026). Only for what the public event search shows: a published event, listed, on a
-- published Public ministry page. A repeat date without its own picture uses the series' one (events_cover_of). Anything else answers null, so a draft,
-- a cancelled, unlisted or withdrawn event and an unknown address look the same. The key goes to the server only, never to the visitor.
CREATE FUNCTION public.event_public_cover(p_handle text, p_slug text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior_search text := coalesce(current_setting('app.public_event_search', true), ''); prior_tenant text := coalesce(current_setting('app.events_tenant', true), '');
  target record; event public.events; result jsonb;
BEGIN
  PERFORM set_config('app.public_event_search', 'on', true);
  SELECT e.tenant_id, e.id INTO target
    FROM public.bio_pages b
    JOIN public.event_public_pages p ON p.tenant_id = b.tenant_id AND p.slug = p_slug
    JOIN public.events e ON e.tenant_id = p.tenant_id AND e.id = p.event_id
    WHERE b.handle = p_handle AND b.status = 'published' AND b.visibility = 'public' AND p.listed AND e.status = 'published';
  IF FOUND THEN
    PERFORM set_config('app.events_tenant', target.tenant_id::text, true);
    SELECT * INTO event FROM public.events WHERE tenant_id = target.tenant_id AND id = target.id;
    SELECT jsonb_build_object('key', f.key, 'name', f.name, 'mime', f.mime) INTO result FROM public.event_files f
      WHERE f.tenant_id = target.tenant_id AND f.id = public.events_cover_of(event) AND f.status = 'ready' AND f.retired_at IS NULL;
  END IF;
  PERFORM set_config('app.events_tenant', prior_tenant, true);
  PERFORM set_config('app.public_event_search', prior_search, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.event_public_cover(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.event_public_cover(text, text) TO harvest_app;
