-- The phone community search finds events of this community only (founder mockup, 18 Dec 2026; reviewer request). A member cannot read the events tables
-- (their owner policy needs the ministry setting), so the search asks this function: the caller must be able to read the published community (the shared
-- member-read predicate, staff roles or an active grant), and only published, not yet ended events placed in that community whose title or description
-- contains the text are returned (id and title; at most 8), and only when the caller is admitted to the event through a live source (events_sources, as the member
-- event list of 0173 does). Anyone else gets an empty list.
CREATE FUNCTION public.community_search_events(p_slug text, p_q text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior text := coalesce(current_setting('app.events_tenant', true), ''); moment timestamptz := now(); needle text := lower(btrim(coalesce(p_q, ''))); c record; result jsonb;
BEGIN
  IF actor IS NULL OR length(needle) < 2 OR length(needle) > 80 THEN RETURN '[]'::jsonb; END IF;
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.community_resolve_slug', coalesce(p_slug, ''), true);
  SELECT communities.tenant_id, communities.id, communities.status INTO c FROM public.communities WHERE communities.slug = p_slug;
  IF c.id IS NULL OR c.status <> 'published' THEN PERFORM public.community_definer_reset(); PERFORM set_config('app.events_tenant', prior, true); RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.community_definer_tenant', c.tenant_id::text, true);
  IF NOT public.community_user_can_read(c.tenant_id, c.id, actor) THEN PERFORM public.community_definer_reset(); PERFORM set_config('app.events_tenant', prior, true); RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.events_tenant', c.tenant_id::text, true);
  SELECT coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', r.id, 'title', r.title) ORDER BY r.starts_at, r.id), '[]'::jsonb) INTO result FROM (
    SELECT e.id, e.title, e.starts_at FROM public.events e
      JOIN public.community_event_links l ON l.tenant_id = e.tenant_id AND l.event_id = e.id
      WHERE l.tenant_id = c.tenant_id AND l.community_id = c.id AND e.status = 'published' AND e.published_at IS NOT NULL AND e.ends_at > moment
        AND public.events_sources(c.tenant_id, e.id, actor, moment) <> '{}'::jsonb
        AND (position(needle in lower(e.title)) > 0 OR position(needle in lower(e.description)) > 0)
      ORDER BY e.starts_at, e.id LIMIT 8) r;
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.events_tenant', prior, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_search_events(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.community_search_events(text, text) TO harvest_app;
