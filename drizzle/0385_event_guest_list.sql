-- The guest list with people from the public page: named, never "Lapsed" (that is only for a member who lost access), and at the door only
-- someone who is going is checked in; whoever comes anyway is marked going first. Number provisional.
CREATE FUNCTION public.event_rsvp_seated(p_rsvp public.event_rsvps, p_now timestamptz) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (p_rsvp).sources ? 'public' OR public.events_still_admitted((p_rsvp).sources, public.events_sources((p_rsvp).tenant_id, (p_rsvp).event_id, (p_rsvp).user_id, p_now), p_now)
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.event_rsvp_seated(public.event_rsvps, timestamptz) FROM PUBLIC, harvest_app;--> statement-breakpoint
-- Exact replacements in the functions as they stand; each anchor must appear exactly once.
DO $$ DECLARE definition text; step record;
BEGIN
  FOR step IN SELECT * FROM (VALUES
    ('public.events_perform(uuid,uuid,text,jsonb)', $a$'eligible',public.events_still_admitted(r.sources,public.events_sources(p_tenant,p_id,r.user_id,moment),moment))$a$,
      $b$'name',(SELECT u.name FROM public.users u WHERE u.id=r.user_id),
          'eligible',(r.sources ? 'public' OR public.events_still_admitted(r.sources,public.events_sources(p_tenant,p_id,r.user_id,moment),moment)))$b$),
    ('public.event_checkin_record(public.event_rsvps,text)', $a$'rsvp', p_rsvp.state,$a$, $b$'rsvp', p_rsvp.state, 'eligible', public.event_rsvp_seated(p_rsvp, clock_timestamp()),$b$),
    -- Only someone who is going; a check-in already made can still be taken back.
    ('public.event_checkin_apply(public.events,text,jsonb)', $a$IF (rsvp.state = 'not_going' OR NOT eligible)$a$, $b$IF (rsvp.state <> 'going' OR NOT eligible)$b$),
    ('public.event_checkin_apply(public.events,text,jsonb)', $a$eligible := public.event_rsvp_admitted(rsvp, moment);$a$, $b$eligible := public.event_rsvp_seated(rsvp, moment);$b$),
    -- People who are going come first; the count is of those who have a seat.
    ('public.event_checkin_perform(uuid,uuid,text,text,jsonb)', $a$AND (p_input->>'after' IS NULL OR r.checkin_user_id > (p_input->>'after')::uuid)$a$,
      $b$AND (p_input->>'after' IS NULL OR (r.state <> 'going', r.checkin_user_id) > (
          SELECT x.state <> 'going', x.checkin_user_id FROM public.event_rsvps x WHERE x.tenant_id = p_tenant AND x.event_id = p_event AND x.checkin_user_id = (p_input->>'after')::uuid))$b$),
    ('public.event_checkin_perform(uuid,uuid,text,text,jsonb)', $a$SELECT public.event_checkin_record(r, u.name) AS item, r.checkin_user_id AS cursor$a$,
      $b$SELECT public.event_checkin_record(r, u.name) AS item, r.checkin_user_id AS cursor, r.state <> 'going' AS later$b$),
    ('public.event_checkin_perform(uuid,uuid,text,text,jsonb)', $a$ORDER BY r.checkin_user_id LIMIT 101$a$, $b$ORDER BY r.state <> 'going', r.checkin_user_id LIMIT 101$b$),
    ('public.event_checkin_perform(uuid,uuid,text,text,jsonb)', $a$row_number() OVER (ORDER BY cursor) AS row_number$a$, $b$row_number() OVER (ORDER BY later, cursor) AS row_number$b$),
    ('public.event_checkin_perform(uuid,uuid,text,text,jsonb)', $a$jsonb_agg(item ORDER BY cursor)$a$, $b$jsonb_agg(item ORDER BY row_number)$b$),
    ('public.event_checkin_perform(uuid,uuid,text,text,jsonb)', $a$count(*) FILTER (WHERE state = 'going') AS going
      FROM public.event_rsvps WHERE (tenant_id, event_id) = (p_tenant, p_event)$a$, $b$count(*) FILTER (WHERE state = 'going' AND public.event_rsvp_seated(x, clock_timestamp())) AS going
      FROM public.event_rsvps x WHERE (tenant_id, event_id) = (p_tenant, p_event)$b$),
    -- The screen shows "Mark as going" only inside that window.
    ('public.event_checkin_perform(uuid,uuid,text,text,jsonb)', $a$'counts', jsonb_build_object('checkedIn', counts.checked_in, 'going', counts.going))$a$,
      $b$'counts', jsonb_build_object('checkedIn', counts.checked_in, 'going', counts.going), 'open', event.status = 'published'
        AND clock_timestamp() BETWEEN event.starts_at - interval '12 hours' AND event.ends_at + interval '12 hours')$b$),
    -- "Mark as going" at the door, by the same people who may check in.
    ('public.event_checkin_operate(uuid,uuid,text,jsonb)', $a$p_action NOT IN ('list', 'apply', 'pass')$a$, $b$p_action NOT IN ('list', 'apply', 'pass', 'going')$b$),
    ('public.event_checkin_perform(uuid,uuid,text,text,jsonb)', $a$IF p_action = 'apply' THEN$a$, $b$IF p_action = 'going' THEN
    SELECT e.* INTO event FROM public.events e WHERE (e.tenant_id, e.id) = (p_tenant, p_event) FOR UPDATE;
    IF NOT FOUND THEN RETURN missing; END IF;
    -- The same window as check-in: from 12 hours before the start until 12 hours after the end. Outside it a person's own answer stands.
    moment := clock_timestamp();
    IF event.status <> 'published' OR moment < event.starts_at - interval '12 hours' OR moment > event.ends_at + interval '12 hours' THEN
      RETURN '{"outcome":"event_not_open"}';
    END IF;
    UPDATE public.event_rsvps r SET state = 'going', waitlisted_at = NULL, version = r.version + 1, updated_at = clock_timestamp()
      WHERE r.tenant_id = p_tenant AND r.event_id = p_event AND (r.checkin_user_id = (p_input->>'userId')::uuid OR lower(r.user_id) = p_input->>'userId') AND public.event_checkin_user_id(r) = (p_input->>'userId')::uuid AND r.state <> 'going'
        AND public.event_rsvp_seated(r, clock_timestamp())
      RETURNING r.* INTO rsvp;
    IF rsvp.user_id IS NULL THEN RETURN missing; END IF;
    INSERT INTO public.audit_logs(tenant_id, actor_id, action, target_id, metadata)
      VALUES (p_tenant, p_actor, 'events.checkin.going', p_event::text, jsonb_build_object('userId', rsvp.checkin_user_id));
    RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('record',
      public.event_checkin_record(rsvp, (SELECT u.name FROM public.users u WHERE u.id = rsvp.user_id))));
  END IF;
  IF p_action = 'apply' THEN$b$)
  ) AS s(fn, anchor, wanted) LOOP
    definition := pg_catalog.pg_get_functiondef(step.fn::regprocedure);
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, step.anchor, '')) <> pg_catalog.length(step.anchor) THEN
      RAISE EXCEPTION 'event guest list: unexpected body of % near %', step.fn, step.anchor; END IF;
    EXECUTE pg_catalog.replace(definition, step.anchor, step.wanted);
  END LOOP;
END $$;
