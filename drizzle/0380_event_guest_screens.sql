-- Guests' side of events: a cancelled event keeps a message and tells the people who answered; an online link reaches only people who answered Going;
-- people who registered on a public page can check in; a public event has a waiting list; a freed seat is told in the app. Number provisional.
ALTER TABLE "event_notices" ADD COLUMN "kind" text DEFAULT 'changed' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "cancel_message" text;--> statement-breakpoint
ALTER TABLE "event_notices" ADD CONSTRAINT "event_notice_kind" CHECK ("event_notices"."kind" in ('changed', 'cancelled', 'seat_free'));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "event_cancel_message" CHECK ("events"."cancel_message" is null or char_length("events"."cancel_message") <= 500);--> statement-breakpoint
-- Switching off "Time or place changed" must not silence a cancellation or a free seat.
DO $$ DECLARE definition text := pg_catalog.pg_get_functiondef('public.notification_mute_gate()'::regprocedure);
  anchor constant text := $a$CASE WHEN row_data ->> 'live_event_id' IS NULL THEN 'event_changed' ELSE 'live_reminder' END$a$;
BEGIN
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN RAISE EXCEPTION 'event guests: unexpected mute gate'; END IF;
  EXECUTE pg_catalog.replace(definition, anchor, $b$CASE WHEN row_data ->> 'live_event_id' IS NOT NULL THEN 'live_reminder'
    WHEN coalesce(row_data ->> 'kind', 'changed') = 'changed' THEN 'event_changed' ELSE 'event_' || (row_data ->> 'kind') END$b$);
END $$;--> statement-breakpoint
-- One notice function for a change and a cancellation; the trigger says which. The newest news replaces an unread one for the same event or series.
CREATE OR REPLACE FUNCTION public.event_change_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); told text := coalesce(TG_ARGV[0], 'changed');
BEGIN
  PERFORM set_config('app.event_notice', NEW.tenant_id::text, true);
  INSERT INTO public.event_notices (tenant_id, recipient_user_id, event_id, group_key, kind)
    SELECT NEW.tenant_id, r.user_id, NEW.id, coalesce((to_jsonb(NEW) ->> 'series_root')::uuid, NEW.id), told FROM public.event_rsvps r
      WHERE r.tenant_id = NEW.tenant_id AND r.event_id = NEW.id AND r.state IN ('going', 'maybe', 'waitlisted') AND r.user_id IS DISTINCT FROM actor
    ON CONFLICT (tenant_id, recipient_user_id, group_key) WHERE read_at IS NULL DO UPDATE SET event_id = excluded.event_id, kind = excluded.kind, created_at = now()
      -- An unread cancellation is not replaced by later news about another date of the series.
      WHERE event_notices.kind <> 'cancelled' OR excluded.kind = 'cancelled';
  PERFORM set_config('app.event_notice', '', true);
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER event_cancel_notice AFTER UPDATE OF status ON public.events
  FOR EACH ROW WHEN (OLD.status = 'published' AND NEW.status = 'cancelled' AND NEW.ends_at > now())
  EXECUTE FUNCTION public.event_change_notice('cancelled');--> statement-breakpoint
-- A seat that comes free (someone no longer going, or more seats) is told to the next people in line, as many as there are free seats. Claiming stays theirs.
CREATE FUNCTION public.event_seat_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid; target uuid; ev public.events; free integer; prior text := coalesce(current_setting('app.events_tenant', true), '');
BEGIN
  IF TG_TABLE_NAME = 'events' THEN tenant := NEW.tenant_id; target := NEW.id; ELSE tenant := OLD.tenant_id; target := OLD.event_id; END IF;
  PERFORM set_config('app.events_tenant', tenant::text, true);
  PERFORM set_config('app.event_notice', tenant::text, true);
  SELECT * INTO ev FROM public.events e WHERE e.tenant_id = tenant AND e.id = target;
  IF FOUND AND ev.status = 'published' AND ev.waitlist_enabled AND ev.starts_at > clock_timestamp() THEN
    -- No limit any more: there is a seat for everyone in line (free stays empty, and LIMIT takes all).
    free := ev.capacity - (SELECT count(*) FROM public.event_rsvps r WHERE r.tenant_id = tenant AND r.event_id = target AND r.state = 'going')::integer;
    IF free IS NULL OR free > 0 THEN
      INSERT INTO public.event_notices (tenant_id, recipient_user_id, event_id, group_key, kind)
        SELECT tenant, r.user_id, target, coalesce((to_jsonb(ev) ->> 'series_root')::uuid, target), 'seat_free' FROM public.event_rsvps r
          WHERE r.tenant_id = tenant AND r.event_id = target AND r.state = 'waitlisted' ORDER BY r.waitlisted_at, r.user_id LIMIT free
        ON CONFLICT (tenant_id, recipient_user_id, group_key) WHERE read_at IS NULL DO UPDATE SET event_id = excluded.event_id, kind = excluded.kind, created_at = now()
          WHERE event_notices.kind <> 'cancelled';
    END IF;
  END IF;
  PERFORM set_config('app.event_notice', '', true);
  PERFORM set_config('app.events_tenant', prior, true);
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.event_seat_notice() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER event_seat_left AFTER UPDATE OF state ON public.event_rsvps
  FOR EACH ROW WHEN (OLD.state = 'going' AND NEW.state IS DISTINCT FROM 'going') EXECUTE FUNCTION public.event_seat_notice();--> statement-breakpoint
CREATE TRIGGER event_seat_added AFTER UPDATE OF capacity ON public.events
  FOR EACH ROW WHEN (OLD.capacity IS NOT NULL AND (NEW.capacity IS NULL OR NEW.capacity > OLD.capacity)) EXECUTE FUNCTION public.event_seat_notice();--> statement-breakpoint
-- The message guests read, by an owner or admin, for events that are cancelled.
CREATE FUNCTION public.event_cancel_message(p_tenant uuid, p_events uuid[], p_message text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior text := coalesce(current_setting('app.events_tenant', true), ''); changed integer := 0;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR char_length(coalesce(p_message, '')) > 500 THEN RETURN 0; END IF;
  PERFORM 1 FROM public.workspace_members w WHERE w.tenant_id = p_tenant AND w.user_id = actor FOR SHARE;
  IF NOT public.events_is_manager(p_tenant, actor) THEN RETURN 0; END IF;
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  UPDATE public.events SET cancel_message = nullif(btrim(p_message), '') WHERE tenant_id = p_tenant AND id = ANY (p_events) AND status = 'cancelled';
  GET DIAGNOSTICS changed = ROW_COUNT;
  PERFORM set_config('app.events_tenant', prior, true);
  RETURN changed;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.event_cancel_message(uuid, uuid[], text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.event_cancel_message(uuid, uuid[], text) TO harvest_app;--> statement-breakpoint
-- A registration counts for admission through a community, or from a public page that is still listed.
CREATE FUNCTION public.event_rsvp_admitted(p_rsvp public.event_rsvps, p_now timestamptz) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.events_still_admitted((p_rsvp).sources, public.events_sources((p_rsvp).tenant_id, (p_rsvp).event_id, (p_rsvp).user_id, p_now), p_now)
    OR ((p_rsvp).sources ? 'public' AND EXISTS (SELECT FROM public.event_public_pages p WHERE p.tenant_id = (p_rsvp).tenant_id AND p.event_id = (p_rsvp).event_id AND p.listed))
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.event_rsvp_admitted(public.event_rsvps, timestamptz) FROM PUBLIC;--> statement-breakpoint
-- Public registrations queue too, so nobody takes a seat ahead of someone waiting.
CREATE OR REPLACE FUNCTION public.events_waiting_ahead(p_event public.events, p_user text, p_queued timestamptz, p_now timestamptz)
RETURNS integer LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*)::integer FROM public.event_rsvps r
  WHERE r.tenant_id = p_event.tenant_id AND r.event_id = p_event.id AND r.state = 'waitlisted' AND r.user_id <> p_user
    AND p_event.starts_at > p_now
    AND (p_queued IS NULL OR (r.waitlisted_at, r.user_id) < (p_queued, p_user))
    AND public.event_rsvp_admitted(r, p_now)
$$;--> statement-breakpoint
-- Exact replacements in the functions as they stand; each anchor must appear exactly once.
DO $$ DECLARE fn text; definition text; anchor text; wanted text; step record;
BEGIN
  FOR step IN SELECT * FROM (VALUES
    -- A public visitor may join or leave the waiting list; "going" waits behind those already in line.
    ('public.event_public_rsvp(text,text,text)', $a$p_state NOT IN ('going', 'not_going')$a$, $b$p_state NOT IN ('going', 'not_going', 'waitlisted')$b$),
    ('public.event_public_rsvp(text,text,text)', $a$AND ev.capacity <= public.events_occupied(ev.tenant_id, ev.id, clock_timestamp()) THEN$a$,
      $b$AND ev.capacity <= public.events_occupied(ev.tenant_id, ev.id, clock_timestamp()) + public.events_waiting_ahead(ev, actor,
       (SELECT w.waitlisted_at FROM public.event_rsvps w WHERE w.tenant_id = ev.tenant_id AND w.event_id = ev.id AND w.user_id = actor AND w.state = 'waitlisted'), clock_timestamp()) THEN$b$),
    ('public.event_public_rsvp(text,text,text)', $a$INSERT INTO public.event_rsvps (tenant_id, event_id, user_id, state, sources)$a$,
      $b$IF p_state = 'waitlisted' THEN
    -- Only for a full event with a waiting list that has not started, and never for someone who already has a seat.
    IF NOT ev.waitlist_enabled OR ev.capacity IS NULL OR ev.starts_at <= clock_timestamp()
       OR EXISTS (SELECT FROM public.event_rsvps r WHERE r.tenant_id = ev.tenant_id AND r.event_id = ev.id AND r.user_id = actor AND r.state = 'going')
       OR ev.capacity > public.events_occupied(ev.tenant_id, ev.id, clock_timestamp()) + public.events_waiting_ahead(ev, actor, NULL, clock_timestamp()) THEN
      PERFORM public.bio_scope_restore(prior); PERFORM set_config('app.events_tenant', prior_events, true); RETURN '{"outcome":"open"}';
    END IF;
  END IF;
  INSERT INTO public.event_rsvps (tenant_id, event_id, user_id, state, sources, waitlisted_at)$b$),
    ('public.event_public_rsvp(text,text,text)', $a$'{"public":{"epoch":"public","until":null}}'::jsonb)$a$,
      $b$'{"public":{"epoch":"public","until":null}}'::jsonb, CASE WHEN p_state = 'waitlisted' THEN clock_timestamp() END)$b$),
    ('public.event_public_rsvp(text,text,text)', $a$waitlisted_at = NULL,$a$,
      $b$waitlisted_at = CASE WHEN excluded.state = 'waitlisted' THEN coalesce(event_rsvps.waitlisted_at, excluded.waitlisted_at) END,$b$),
    -- The public list says whether an event keeps a waiting list.
    ('public.ministry_public_events(text,text)', $a$'capacity', q.capacity, 'going', q.going,$a$, $b$'capacity', q.capacity, 'waitlist', q.waitlist_enabled, 'going', q.going,$b$),
    ('public.ministry_public_events(text,text)', $a$e.location, e.capacity,$a$, $b$e.location, e.capacity, e.waitlist_enabled,$b$),
    -- The join link reaches only someone who answered Going.
    ('public.events_perform(uuid,uuid,text,jsonb)', $a$IF p_action='join' AND (access='{}'::jsonb OR event.status<>'published') THEN RETURN missing; END IF;$a$,
      $b$IF p_action='join' AND (access='{}'::jsonb OR event.status<>'published' OR NOT EXISTS (SELECT FROM public.event_rsvps r WHERE r.tenant_id=p_tenant AND r.event_id=p_id AND r.user_id=actor AND r.state='going')) THEN RETURN missing; END IF;$b$),
    -- People who registered on the public page have a check-in code too.
    ('public.event_checkin_perform(uuid,uuid,text,text,jsonb)', $a$rsvp.state <> 'going' OR NOT public.events_still_admitted(rsvp.sources,
      public.events_sources(p_tenant, p_event, p_actor, moment), moment) THEN$a$, $b$rsvp.state <> 'going' OR NOT public.event_rsvp_admitted(rsvp, moment) THEN$b$),
    ('public.event_checkin_apply(public.events,text,jsonb)', $a$eligible := public.events_still_admitted(rsvp.sources,
    public.events_sources(p_event.tenant_id, p_event.id, rsvp.user_id, moment), moment);$a$, $b$eligible := public.event_rsvp_admitted(rsvp, moment);$b$),
    -- A cancelled event keeps its public page for those who registered, with the message.
    ('public.my_events()', $a$'status', ev.status,$a$, $b$'status', ev.status, 'cancelMessage', ev.cancel_message,$b$),
    ('public.my_events()', $a$CASE WHEN public_ok AND ev.status = 'published' THEN$a$, $b$CASE WHEN public_ok THEN$b$)
  ) AS s(fn, anchor, wanted) LOOP
    definition := pg_catalog.pg_get_functiondef(step.fn::regprocedure);
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, step.anchor, '')) <> pg_catalog.length(step.anchor) THEN
      RAISE EXCEPTION 'event guests: unexpected body of % near %', step.fn, step.anchor; END IF;
    EXECUTE pg_catalog.replace(definition, step.anchor, step.wanted);
  END LOOP;
END $$;--> statement-breakpoint
-- The public page of a cancelled, listed event: what a visitor saw before, plus the ministry's message. Never a join link.
CREATE FUNCTION public.ministry_public_cancelled_event(p_handle text, p_slug text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.bio_scope_clear(false); prior_events text := coalesce(current_setting('app.events_tenant', true), '');
  page public.bio_pages; result jsonb;
BEGIN
  IF public.valid_bio_handle(p_handle) IS TRUE AND p_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT * INTO page FROM public.bio_pages WHERE handle = p_handle AND status = 'published';
    IF FOUND THEN
      PERFORM set_config('app.events_tenant', page.tenant_id::text, true);
      SELECT jsonb_build_object('slug', p.slug, 'title', e.title, 'startsAt', e.starts_at, 'endsAt', e.ends_at, 'timeZone', e.time_zone, 'online', p.online,
          'location', CASE WHEN p.online OR NOT p.show_location THEN NULL ELSE e.location END, 'message', e.cancel_message) INTO result
        FROM public.event_public_pages p JOIN public.events e ON e.tenant_id = p.tenant_id AND e.id = p.event_id
        WHERE p.tenant_id = page.tenant_id AND p.slug = p_slug AND p.listed AND e.status = 'cancelled' AND e.published_at IS NOT NULL;
    END IF;
  END IF;
  PERFORM public.bio_scope_restore(prior);
  PERFORM set_config('app.events_tenant', prior_events, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.ministry_public_cancelled_event(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.ministry_public_cancelled_event(text, text) TO harvest_app;--> statement-breakpoint
-- The person's own join link: only while they are Going to a published event they are still admitted to, and only from the link's window until the end.
CREATE FUNCTION public.event_my_link(p_tenant uuid, p_event uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); moment timestamptz := clock_timestamp(); prior jsonb;
  mine public.event_rsvps; ev public.events; link public.event_join_links; opens timestamptz; result jsonb := '{"outcome":"none"}';
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR p_event IS NULL THEN RETURN result; END IF;
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  prior := public.bio_scope_clear(false);
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.my_events', 'on', true);
  SELECT * INTO mine FROM public.event_rsvps r WHERE r.tenant_id = p_tenant AND r.event_id = p_event AND r.user_id = actor;
  PERFORM set_config('app.my_events', '', true);
  IF mine.state = 'going' THEN
    PERFORM set_config('app.events_tenant', p_tenant::text, true);
    PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
    SELECT * INTO ev FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event AND e.status = 'published';
    IF FOUND AND moment < ev.ends_at THEN
      SELECT * INTO link FROM public.event_join_links j WHERE j.tenant_id = p_tenant AND j.event_id = p_event;
      IF link.url IS NOT NULL AND public.event_rsvp_admitted(mine, moment) THEN
        opens := ev.starts_at - make_interval(mins => link.window_minutes);
        result := jsonb_build_object('outcome', 'ok', 'opensAt', opens, 'url', CASE WHEN moment >= opens THEN link.url END);
      END IF;
    END IF;
    PERFORM set_config('app.events_tenant', '', true);
    PERFORM set_config('app.community_definer_tenant', '', true);
  END IF;
  PERFORM public.bio_scope_restore(prior);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.event_my_link(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.event_my_link(uuid, uuid) TO harvest_app;
