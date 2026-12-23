-- U03: the global search finds events of any date. The events tables have no grant to the app, so a definer function answers, with the same rights as
-- opening the event (events_perform 'get'): a manager of Events sees every event of the ministry; anyone else only a published event they are admitted to
-- through a live source (events_sources), with the slug of the community that admits them, so the result can open there (null for a manager).
-- At most 5 titles; upcoming first, then the most recent. Anyone else gets an empty list.
CREATE FUNCTION public.events_search(p_tenant uuid, p_q text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); needle text := lower(btrim(coalesce(p_q, '')));
  previous_tenant text := current_setting('app.events_tenant', true); previous_community text := current_setting('app.community_definer_tenant', true);
  moment timestamptz := statement_timestamp(); is_manager boolean; result jsonb;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR length(needle) < 2 OR length(needle) > 100 THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
  is_manager := public.events_is_manager(p_tenant, actor);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'community', r.community) ORDER BY r.rank), '[]'::jsonb) INTO result FROM (
    SELECT q.id, q.title,
        CASE WHEN NOT is_manager THEN (SELECT c.slug FROM public.community_event_links l
          JOIN public.communities c ON c.tenant_id = l.tenant_id AND c.id = l.community_id
          -- Only a community that lets the person in (the rule its pages use), never merely one they have a membership row in.
          WHERE l.tenant_id = p_tenant AND l.event_id = q.id AND c.status = 'published' AND public.community_can_read(p_tenant, c.id)
          ORDER BY c.name, c.slug LIMIT 1) END AS community,
        row_number() OVER (ORDER BY (q.ends_at < moment), CASE WHEN q.ends_at >= moment THEN q.starts_at END, q.starts_at DESC, q.id) AS rank
      FROM public.events q
      WHERE q.tenant_id = p_tenant AND position(needle in lower(q.title)) > 0
        AND (is_manager OR (q.published_at IS NOT NULL AND public.events_sources(p_tenant, q.id, actor, moment) <> '{}'::jsonb))
      ORDER BY rank LIMIT 5) r;
  PERFORM set_config('app.events_tenant', coalesce(previous_tenant, ''), true);
  PERFORM set_config('app.community_definer_tenant', coalesce(previous_community, ''), true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.events_search(uuid, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.events_search(uuid, text) TO harvest_app;
--> statement-breakpoint
-- The public event search of Discover: published, listed events of ministries whose public page is published and Public (an Unlisted page is for those
-- with the link, so it is in no search), across ministries, readable signed out.
-- No counts, no drafts, no cancelled and no link-only events. The flag opens only those rows, only to this function, and is cleared before it returns.
CREATE POLICY public_event_search ON public.bio_pages FOR SELECT TO CURRENT_USER
  USING (status = 'published' AND visibility = 'public' AND current_setting('app.public_event_search', true) = 'on');--> statement-breakpoint
CREATE POLICY public_event_search ON public.events FOR SELECT TO CURRENT_USER
  USING (status = 'published' AND current_setting('app.public_event_search', true) = 'on');--> statement-breakpoint
CREATE POLICY public_event_search ON public.event_public_pages FOR SELECT TO CURRENT_USER
  USING (listed AND current_setting('app.public_event_search', true) = 'on');--> statement-breakpoint
CREATE FUNCTION public.public_event_search(p_q text, p_from timestamptz, p_to timestamptz, p_after_start timestamptz, p_after_id uuid, p_limit integer DEFAULT 24)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := coalesce(current_setting('app.public_event_search', true), ''); needle text := left(lower(btrim(coalesce(p_q, ''))), 100); result jsonb;
BEGIN
  PERFORM set_config('app.public_event_search', 'on', true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'startsAt', r.starts_at, 'endsAt', r.ends_at, 'timeZone', r.time_zone,
      'online', r.online, 'place', r.place, 'host', r.host, 'handle', r.handle, 'slug', r.slug) ORDER BY r.starts_at, r.id), '[]'::jsonb) INTO result
    FROM (SELECT e.id, e.title, e.starts_at, e.ends_at, e.time_zone, p.online,
        CASE WHEN p.show_location AND NOT p.online THEN e.location END AS place, b.published->>'name' AS host, b.handle, p.slug
      FROM public.event_public_pages p
      JOIN public.events e ON e.tenant_id = p.tenant_id AND e.id = p.event_id
      JOIN public.bio_pages b ON b.tenant_id = p.tenant_id
      WHERE p.listed AND e.status = 'published' AND b.status = 'published' AND b.visibility = 'public'
        AND e.ends_at > coalesce(p_from, clock_timestamp()) AND (p_to IS NULL OR e.starts_at < p_to)
        AND (needle = '' OR position(needle in lower(e.title)) > 0 OR position(needle in lower(coalesce(b.published->>'name', ''))) > 0)
        AND (p_after_start IS NULL OR p_after_id IS NULL OR (e.starts_at, e.id) > (p_after_start, p_after_id))
      ORDER BY e.starts_at, e.id LIMIT greatest(1, least(coalesce(p_limit, 24), 50))) r;
  PERFORM set_config('app.public_event_search', prior, true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.public_event_search(text, timestamptz, timestamptz, timestamptz, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_event_search(text, timestamptz, timestamptz, timestamptz, uuid, integer) TO harvest_app;--> statement-breakpoint
-- Add the flag exactly once to each reset function, so a value set by a caller never reaches another definer. Found by name, so the latest body is changed.
DO $$ DECLARE fn text; def text; marker constant text := '''app.events_tenant''';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, marker, '')) <> length(marker) OR position('app.public_event_search' IN def) > 0 THEN
      RAISE EXCEPTION 'public event search: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, marker, marker || ',''app.public_event_search''');
  END LOOP;
END $$;
