-- A community Harvest has paused (0184) gives nobody access through it. Events read their community's links in one place, events_sources; the
-- ministry's own staff, public event pages and projects do not go through it and are unchanged. Nothing is removed: answers and places are
-- there again when the pause ends. Points are left to the owners and admins to read, and no livestream is planned, started or set up while the
-- pause lasts (ending one that runs, or calling off a planned one, stays possible, with all the set-up screen sends with it).
-- A "going" given before the pause keeps its seat in every count, and the ministry's staff can still check that person in: the seat count, the
-- door and the staff roster read events_held_sources, the lookup as it was. The person's own access reads events_sources, which leaves a paused
-- community out.
-- Each function is patched on its live definition, so what later migrations changed in it is kept; each anchor must appear exactly the stated
-- number of times or the migration fails.
DO $$
DECLARE patch record; def text; updated text; found integer;
BEGIN
  -- The lookup as it stands, under a second name, before the first patch below changes the original.
  def := pg_catalog.pg_get_functiondef('public.events_sources(uuid,uuid,text,timestamptz,boolean)'::regprocedure);
  IF pg_catalog.strpos(def, 'FUNCTION public.events_sources(') = 0 THEN RAISE EXCEPTION '0442: events_sources not found'; END IF;
  EXECUTE pg_catalog.replace(def, 'FUNCTION public.events_sources(', 'FUNCTION public.events_held_sources(');
  REVOKE ALL ON FUNCTION public.events_held_sources(uuid,uuid,text,timestamptz,boolean) FROM PUBLIC;
  FOR patch IN SELECT * FROM (VALUES
    (1, 'public.events_sources(uuid,uuid,text,timestamptz,boolean)', 2,
      $a$WHERE l.tenant_id=p_tenant AND l.event_id=p_event$a$,
      $a$WHERE l.tenant_id=p_tenant AND l.event_id=p_event AND NOT public.community_harvest_hidden(l.community_id)$a$),
    (2, 'public.community_points_scoped(uuid,uuid,text,text,jsonb)', 1,
      $a$IF actor_role IS NULL THEN RETURN missing; END IF;$a$,
      $a$IF actor_role IS NULL THEN RETURN missing; END IF;
  IF public.community_harvest_hidden(p_community) AND actor_role NOT IN ('owner', 'admin') THEN RETURN missing; END IF;$a$),
    (3, 'public.community_points_overview_scoped(uuid,uuid,text,text,jsonb)', 1,
      $a$IF actor_role IS NULL THEN RETURN missing; END IF;$a$,
      $a$IF actor_role IS NULL THEN RETURN missing; END IF;
  IF public.community_harvest_hidden(p_community) AND actor_role NOT IN ('owner', 'admin') THEN RETURN missing; END IF;$a$),
    (4, 'public.community_live_save(text,uuid,integer,text,text,timestamptz,timestamptz,text,text)', 1,
      $a$SELECT * INTO ctx FROM public.community_live_manager_context(p_slug);$a$,
      $a$SELECT * INTO ctx FROM public.community_live_manager_context(p_slug);
 IF public.community_harvest_hidden(ctx.o_community) AND NOT EXISTS (SELECT 1 FROM public.community_live_events e
   WHERE e.tenant_id=ctx.o_tenant AND e.community_id=ctx.o_community AND e.id=p_id
     AND ((e.state='live' AND p_state='ended') OR (e.state IN ('draft','scheduled') AND p_state='cancelled'))) THEN
   RAISE EXCEPTION 'live_access_denied' USING ERRCODE='42501'; END IF;$a$),
    (5, 'public.community_live_donation_link(text,uuid,boolean,text)', 1,
      $a$IF p_write THEN$a$,
      $a$IF p_write AND p_url IS NOT NULL AND public.community_harvest_hidden(ctx.o_community) AND NOT EXISTS (SELECT 1 FROM public.community_live_events e
      WHERE e.tenant_id=ctx.o_tenant AND e.community_id=ctx.o_community AND e.id=p_event AND e.state IN ('ended','cancelled')) THEN
    RAISE EXCEPTION 'live_access_denied' USING ERRCODE='42501'; END IF;
  IF p_write THEN$a$),
    (6, 'public.community_live_options(text,uuid,uuid,boolean,integer)', 1,
      $a$SELECT * INTO ctx FROM public.community_live_manager_context(p_slug);$a$,
      $a$SELECT * INTO ctx FROM public.community_live_manager_context(p_slug);
  -- The set-up screen sends the options with "ended" or "cancelled" too: the stream is already in that state here, saved just before.
  IF public.community_harvest_hidden(ctx.o_community) AND NOT EXISTS (SELECT 1 FROM public.community_live_events e
    WHERE e.tenant_id=ctx.o_tenant AND e.community_id=ctx.o_community AND e.id=p_event AND e.state IN ('ended','cancelled')) THEN
    RAISE EXCEPTION 'live_access_denied' USING ERRCODE='42501'; END IF;$a$),
    -- Turning the public page on while ending a stream changes nothing during the pause, and does not stop the ending.
    (7, 'public.community_live_public_set(text,uuid,boolean)', 1,
      $a$IF p_on IS NULL OR (p_on AND page IS NULL) THEN$a$,
      $a$IF p_on AND public.community_harvest_hidden(ctx.o_community) AND EXISTS (SELECT 1 FROM public.community_live_events e
      WHERE e.tenant_id=ctx.o_tenant AND e.community_id=ctx.o_community AND e.id=p_event AND e.state IN ('ended','cancelled')) THEN
    PERFORM public.community_definer_reset(); PERFORM set_config('app.live_community', '', true);
    RETURN false; END IF;
  IF p_on IS NULL OR (p_on AND page IS NULL) THEN$a$),
    (8, 'public.events_occupied(uuid,uuid,timestamptz)', 1,
      $a$public.events_sources($a$, $a$public.events_held_sources($a$),
    (9, 'public.event_rsvp_seated(public.event_rsvps,timestamptz)', 1,
      $a$public.events_sources($a$, $a$public.events_held_sources($a$),
    (10, 'public.events_perform(uuid,uuid,text,jsonb)', 1,
      $a$public.events_still_admitted(r.sources,public.events_sources(p_tenant,p_id,r.user_id,moment),moment)$a$,
      $a$public.events_still_admitted(r.sources,public.events_held_sources(p_tenant,p_id,r.user_id,moment),moment)$a$),
    -- A waiting place is kept ahead of later people too.
    (12, 'public.events_waiting_ahead(public.events,text,timestamptz,timestamptz)', 1,
      $a$public.event_rsvp_admitted(r, p_now)$a$,
      $a$(public.events_still_admitted(r.sources, public.events_held_sources(r.tenant_id, r.event_id, r.user_id, p_now), p_now)
      OR (r.sources ? 'public' AND EXISTS (SELECT FROM public.event_public_pages p WHERE p.tenant_id = r.tenant_id AND p.event_id = r.event_id AND p.listed)))$a$),
    -- A person whose seat is held through a paused community and who answers again another way is not refused because of their own seat.
    (11, 'public.events_perform(uuid,uuid,text,jsonb)', 1,
      $a$event.capacity<=public.events_occupied(p_tenant,p_id,moment)$a$,
      $a$event.capacity<=public.events_occupied(p_tenant,p_id,moment)
            - coalesce((entry.state='going' AND public.events_still_admitted(entry.sources,public.events_held_sources(p_tenant,p_id,actor,moment),moment))::integer,0)$a$)
  ) AS p(n, signature, times, anchor, replacement) ORDER BY n
  LOOP
    def := pg_catalog.pg_get_functiondef(patch.signature::regprocedure);
    found := (pg_catalog.length(def) - pg_catalog.length(pg_catalog.replace(def, patch.anchor, ''))) / pg_catalog.length(patch.anchor);
    IF found <> patch.times THEN RAISE EXCEPTION '0442: expected % anchor(s) in %, found %', patch.times, patch.signature, found; END IF;
    updated := pg_catalog.replace(def, patch.anchor, patch.replacement);
    EXECUTE updated;
  END LOOP;
END $$;
