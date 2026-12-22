-- A person's own event registrations across every ministry, for the personal app. The events tables stay reachable only through owner definers; this one adds a
-- read of the caller's own RSVP rows, open only while public.my_events() has set its flag, and returns an event only while the person still has access to it:
-- admitted through a community, or registered on a public page that is still listed and published.
CREATE POLICY my_events_own ON public.event_rsvps FOR SELECT TO CURRENT_USER
  USING (current_setting('app.my_events', true) = 'on' AND user_id = nullif(current_setting('app.user_id', true), ''));
--> statement-breakpoint
CREATE FUNCTION public.my_events() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); moment timestamptz := clock_timestamp(); prior jsonb;
  mine public.event_rsvps[]; r public.event_rsvps; ev public.events; page public.event_public_pages; bio_handle text; bio_name text;
  current_sources jsonb; admitted boolean; public_ok boolean; circle_slug text; circle_name text; result jsonb := '[]'::jsonb;
BEGIN
  IF actor IS NULL THEN RETURN result; END IF;
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  prior := public.bio_scope_clear(false);
  -- The resets blank app.user_id too; put the caller's own verified id back so the row policy sees the same person.
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.my_events', 'on', true);
  SELECT coalesce(array_agg(x), '{}') INTO mine FROM public.event_rsvps x WHERE x.user_id = actor AND x.state <> 'not_going';
  PERFORM set_config('app.my_events', '', true);
  FOREACH r IN ARRAY mine LOOP
    -- The two settings events_operate sets: the event tables, and the community rows admission is read from.
    PERFORM set_config('app.events_tenant', r.tenant_id::text, true);
    PERFORM set_config('app.community_definer_tenant', r.tenant_id::text, true);
    SELECT * INTO ev FROM public.events e WHERE e.tenant_id = r.tenant_id AND e.id = r.event_id
      AND e.status <> 'draft' AND e.ends_at > moment - interval '99 days';
    CONTINUE WHEN NOT FOUND;
    current_sources := public.events_sources(r.tenant_id, r.event_id, actor, moment);
    admitted := public.events_still_admitted(r.sources, current_sources, moment);
    SELECT * INTO page FROM public.event_public_pages p WHERE p.tenant_id = r.tenant_id AND p.event_id = r.event_id AND p.listed;
    public_ok := FOUND;
    bio_handle := NULL; bio_name := NULL;
    IF public_ok THEN
      PERFORM set_config('app.bio_tenant', r.tenant_id::text, true);
      SELECT b.handle, b.published->>'name' INTO bio_handle, bio_name FROM public.bio_pages b WHERE b.tenant_id = r.tenant_id AND b.status = 'published';
      public_ok := FOUND;
      PERFORM set_config('app.bio_tenant', '', true);
    END IF;
    CONTINUE WHEN NOT (admitted OR (r.sources ? 'public' AND public_ok));
    circle_slug := NULL; circle_name := NULL;
    IF admitted THEN
      SELECT c.slug, c.name INTO circle_slug, circle_name FROM public.community_event_links l
        JOIN public.communities c ON c.tenant_id = l.tenant_id AND c.id = l.community_id
        WHERE l.tenant_id = r.tenant_id AND l.event_id = r.event_id
          AND EXISTS (SELECT FROM jsonb_object_keys(current_sources) k WHERE k LIKE l.id::text || ':%')
        ORDER BY c.name, c.slug LIMIT 1;
    END IF;
    result := result || jsonb_build_array(jsonb_build_object(
      'tenantId', r.tenant_id, 'eventId', r.event_id, 'rsvp', r.state, 'title', ev.title, 'description', ev.description,
      'startsAt', ev.starts_at, 'endsAt', ev.ends_at, 'updatedAt', ev.updated_at, 'version', ev.version, 'timeZone', ev.time_zone, 'status', ev.status,
      'reminderMinutes', ev.reminder_minutes,
      'location', CASE WHEN admitted OR (NOT page.online AND page.show_location) THEN ev.location END,
      'hostName', CASE WHEN admitted THEN circle_name ELSE bio_name END,
      'communitySlug', CASE WHEN admitted THEN circle_slug END,
      -- The public page shows published events only, so a cancelled one has no link.
      'publicPath', CASE WHEN public_ok AND ev.status = 'published' THEN '/l/' || bio_handle || '/events/' || page.slug END));
  END LOOP;
  PERFORM set_config('app.events_tenant', '', true);
  PERFORM set_config('app.community_definer_tenant', '', true);
  PERFORM public.bio_scope_restore(prior);
  RETURN coalesce((SELECT jsonb_agg(x ORDER BY (x->>'startsAt')::timestamptz, x->>'eventId') FROM jsonb_array_elements(result) x), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.my_events() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_events() TO harvest_app;
--> statement-breakpoint
-- Add the new flag exactly once to each reset function, found by name so the latest body is the one changed.
DO $$ DECLARE fn text; def text; marker constant text := '''app.events_tenant''';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, marker, '')) <> length(marker) OR position('app.my_events' IN def) > 0 THEN
      RAISE EXCEPTION 'my events: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, marker, marker || ',''app.my_events''');
  END LOOP;
END $$;
