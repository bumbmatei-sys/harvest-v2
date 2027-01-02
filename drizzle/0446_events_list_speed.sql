-- Community speed: a list of events took about 6 ms an event. Nothing about who sees what changes; two costs are taken out.
-- 1. events_project looked up the person's way into the event twice per event, also when the person had given no answer, where there is
--    nothing to check it against (events_still_admitted of no saved sources is always false). It now looks only when there is an answer.
-- 2. The helpers it calls for each event were plain SQL functions, planned again at every call. As PL/pgSQL, with the same body, each
--    connection plans them once.
-- Patched on the live definitions, so what later migrations changed in them is kept; each anchor must be found exactly or the migration fails.
DO $$
DECLARE name text; def text; updated text; body text; head text; part text[];
BEGIN
  def := pg_catalog.pg_get_functiondef('public.events_project(public.events,text,timestamptz)'::regprocedure);
  updated := def;
  FOREACH part SLICE 1 IN ARRAY ARRAY[
    ['public.events_sources(r.tenant_id,r.event_id,p_actor,p_now)', 'CASE WHEN r.user_id IS NOT NULL THEN public.events_sources(r.tenant_id,r.event_id,p_actor,p_now) END'],
    ['public.events_sources(p_event.tenant_id,p_event.id,p_actor,p_now)', 'CASE WHEN r.user_id IS NOT NULL THEN public.events_sources(p_event.tenant_id,p_event.id,p_actor,p_now) END']
  ] LOOP
    IF (pg_catalog.length(updated) - pg_catalog.length(pg_catalog.replace(updated, part[1], ''))) / pg_catalog.length(part[1]) <> 1 THEN
      RAISE EXCEPTION '0446: events_project anchor not found once'; END IF;
    updated := pg_catalog.replace(updated, part[1], part[2]);
  END LOOP;
  EXECUTE updated;

  FOREACH name IN ARRAY ARRAY['public.events_series_of(public.events)', 'public.events_cover_of(public.events)',
    'public.events_occupied(uuid,uuid,timestamptz)', 'public.events_waiting_ahead(public.events,text,timestamptz,timestamptz)'] LOOP
    def := pg_catalog.pg_get_functiondef(name::regprocedure);
    head := pg_catalog.split_part(def, '$function$', 1);
    body := pg_catalog.btrim(pg_catalog.split_part(def, '$function$', 2), E' \t\r\n;');
    IF pg_catalog.strpos(head, 'LANGUAGE sql') = 0 OR body !~* '^SELECT' THEN RAISE EXCEPTION '0446: % is not the expected SQL function', name; END IF;
    -- The closing bracket stands on its own line, so that a comment ending the body cannot swallow it.
    EXECUTE pg_catalog.replace(head, 'LANGUAGE sql', 'LANGUAGE plpgsql') || E'$function$\nBEGIN\n  RETURN (' || body || E'\n  );\nEND\n$function$';
  END LOOP;
END $$;
