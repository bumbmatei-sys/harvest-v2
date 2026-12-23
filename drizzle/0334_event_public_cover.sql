-- The cover of a public event, readable signed out (founder, 23 Dec 2026). For a published, listed event on a published ministry page: its id (the server
-- turns it into the drawn landscape and never sends it on) and, only when the page is Public, the picture. A repeat date without its own picture uses the
-- series' one (events_cover_of), which may belong to another published date of the series even when that date is not listed, as the team sees it. Anything else answers null, so a draft, a cancelled, unlisted or withdrawn event and an unknown address look the same.
-- The key goes to the server only, never to the visitor.
CREATE FUNCTION public.event_public_cover(p_handle text, p_slug text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior_search text := coalesce(current_setting('app.public_event_search', true), ''); prior_tenant text := coalesce(current_setting('app.events_tenant', true), '');
  prior_handle text := coalesce(current_setting('app.bio_handle', true), ''); target record; event public.events; result jsonb;
BEGIN
  PERFORM set_config('app.public_event_search', 'on', true);
  -- A page that is published but not Public is still read by its own address, as its event pages are.
  PERFORM set_config('app.bio_handle', p_handle, true);
  SELECT e.tenant_id, e.id, b.visibility INTO target
    FROM public.bio_pages b
    JOIN public.event_public_pages p ON p.tenant_id = b.tenant_id AND p.slug = p_slug
    JOIN public.events e ON e.tenant_id = p.tenant_id AND e.id = p.event_id
    WHERE b.handle = p_handle AND b.status = 'published' AND p.listed AND e.status = 'published';
  IF FOUND THEN
    PERFORM set_config('app.events_tenant', target.tenant_id::text, true);
    SELECT * INTO event FROM public.events WHERE tenant_id = target.tenant_id AND id = target.id;
    result := jsonb_build_object('id', target.id, 'file', (SELECT jsonb_build_object('key', f.key, 'name', f.name, 'mime', f.mime) FROM public.event_files f
      WHERE f.tenant_id = target.tenant_id AND f.id = public.events_cover_of(event) AND f.status = 'ready' AND f.retired_at IS NULL AND target.visibility = 'public'));
  END IF;
  PERFORM set_config('app.events_tenant', prior_tenant, true);
  PERFORM set_config('app.public_event_search', prior_search, true);
  PERFORM set_config('app.bio_handle', prior_handle, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.event_public_cover(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.event_public_cover(text, text) TO harvest_app;--> statement-breakpoint
-- The reader's own earlier answer, now for a single event too (0328 answered for repeating events only). Owner, grants and access rules stay.
CREATE OR REPLACE FUNCTION public.event_public_answers(p_handle text, p_slug text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior jsonb; prior_events text := coalesce(current_setting('app.events_tenant', true), '');
  page public.bio_pages; root uuid; result jsonb := '[]';
BEGIN
  IF actor IS NULL OR p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR public.valid_bio_handle(p_handle) IS NOT TRUE THEN RETURN result; END IF;
  prior := public.bio_scope_clear(true);
  PERFORM set_config('app.bio_handle', p_handle, true);
  SELECT * INTO page FROM public.bio_pages WHERE handle = p_handle AND status = 'published';
  IF FOUND THEN
    PERFORM set_config('app.events_tenant', page.tenant_id::text, true);
    SELECT e.series_root INTO root FROM public.event_public_pages p JOIN public.events e ON e.tenant_id = p.tenant_id AND e.id = p.event_id
      WHERE p.tenant_id = page.tenant_id AND p.slug = p_slug AND p.listed;
    SELECT coalesce(jsonb_agg(jsonb_build_object('slug', p.slug, 'state', r.state) ORDER BY e.starts_at, p.slug), '[]'::jsonb) INTO result
      FROM public.events e JOIN public.event_public_pages p ON p.tenant_id = e.tenant_id AND p.event_id = e.id AND p.listed
      JOIN public.event_rsvps r ON r.tenant_id = e.tenant_id AND r.event_id = e.id AND r.user_id = actor
      WHERE e.tenant_id = page.tenant_id AND e.status = 'published' AND e.ends_at > clock_timestamp()
        -- A single event has no series: only its own date.
        AND (e.series_root = root OR (root IS NULL AND p.slug = p_slug));
  END IF;
  PERFORM public.bio_scope_restore(prior); PERFORM set_config('app.events_tenant', prior_events, true);
  RETURN result;
END $$;
