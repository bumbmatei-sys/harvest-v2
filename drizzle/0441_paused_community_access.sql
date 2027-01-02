-- A community Harvest has paused (0184) gives nobody access through it. Events read their community's links in one place, events_sources; the
-- ministry's own staff, public event pages and projects do not go through it and are unchanged. Nothing is removed: answers and places are
-- there again when the pause ends. Points are left to the owners and admins to read, and no livestream is planned, started or set up while the
-- pause lasts (ending one that runs, or calling off a planned one, stays possible).
-- Each function is patched on its live definition, so what later migrations changed in it is kept; each anchor must appear exactly the stated
-- number of times or the migration fails.
DO $$
DECLARE patch record; def text; updated text; found integer;
BEGIN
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
      $a$IF p_write AND p_url IS NOT NULL AND public.community_harvest_hidden(ctx.o_community) THEN
    RAISE EXCEPTION 'live_access_denied' USING ERRCODE='42501'; END IF;
  IF p_write THEN$a$),
    (6, 'public.community_live_options(text,uuid,uuid,boolean,integer)', 1,
      $a$SELECT * INTO ctx FROM public.community_live_manager_context(p_slug);$a$,
      $a$SELECT * INTO ctx FROM public.community_live_manager_context(p_slug);
  IF public.community_harvest_hidden(ctx.o_community) THEN RAISE EXCEPTION 'live_access_denied' USING ERRCODE='42501'; END IF;$a$)
  ) AS p(n, signature, times, anchor, replacement) ORDER BY n
  LOOP
    def := pg_catalog.pg_get_functiondef(patch.signature::regprocedure);
    found := (pg_catalog.length(def) - pg_catalog.length(pg_catalog.replace(def, patch.anchor, ''))) / pg_catalog.length(patch.anchor);
    IF found <> patch.times THEN RAISE EXCEPTION '0441: expected % anchor(s) in %, found %', patch.times, patch.signature, found; END IF;
    updated := pg_catalog.replace(def, patch.anchor, patch.replacement);
    EXECUTE updated;
  END LOOP;
END $$;
