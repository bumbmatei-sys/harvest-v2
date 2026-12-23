CREATE TABLE "event_series" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"frequency" text NOT NULL,
	"anchor_date" date NOT NULL,
	"made_through" date NOT NULL,
	"until_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_series_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "event_series_frequency" CHECK ("event_series"."frequency" in ('weekly','biweekly','monthly_date','monthly_weekday'))
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "series_id" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "series_date" date;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "series_root" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "series_changed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "event_series" ADD CONSTRAINT "event_series_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_tenant_id_series_id_event_series_tenant_id_id_fk" FOREIGN KEY ("tenant_id","series_id") REFERENCES "public"."event_series"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_series_root_idx" ON "events" USING btree ("tenant_id","series_root");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_series_date" UNIQUE("tenant_id","series_id","series_date");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "event_series_pair" CHECK (("events"."series_id" is null) = ("events"."series_date" is null));
--> statement-breakpoint
-- Repeating events (U07). Each date is its own event row, so answers, waiting list, check-in, serving shifts, community placement, calendar and the public
-- page keep working per date. The series only remembers the rule. No person's id is stored here. Dates are made up to 12 months ahead, at most 60 still to
-- come; more are made when a manager opens or edits the series or the events list. `series_root` stays the same when "this and following" splits a series,
-- so a split one still counts, and is listed, once.
ALTER TABLE public.event_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_series FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_series FROM PUBLIC, harvest_app;
CREATE POLICY event_owner_scope ON public.event_series TO CURRENT_USER
  USING (tenant_id = nullif(current_setting('app.events_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.events_tenant', true), '')::uuid);
--> statement-breakpoint
-- The day a monthly rule gives in one month: the anchor's day (or the month's last day), or its weekday of the month (a fifth one means the last).
CREATE FUNCTION public.events_series_day(p_frequency text, p_anchor date, p_month date) RETURNS date
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN p_frequency = 'monthly_date' THEN least(m.first + (extract(day FROM p_anchor)::integer - 1), m.last)
    WHEN (extract(day FROM p_anchor)::integer - 1) / 7 < 4 THEN
      m.first + ((extract(dow FROM p_anchor)::integer - extract(dow FROM m.first)::integer + 7) % 7) + 7 * ((extract(day FROM p_anchor)::integer - 1) / 7)
    ELSE m.last - ((extract(dow FROM m.last)::integer - extract(dow FROM p_anchor)::integer + 7) % 7)
  END
  FROM (SELECT date_trunc('month', p_month::timestamp)::date AS first, (date_trunc('month', p_month::timestamp) + interval '1 month')::date - 1 AS last) m
$$;
REVOKE ALL ON FUNCTION public.events_series_day(text, date, date) FROM PUBLIC;
--> statement-breakpoint
-- The dates after the first one, in calendar days of the event's own time zone. A shorter month uses its last day; a fifth weekday means the last one.
CREATE FUNCTION public.events_series_dates(p_frequency text, p_first date, p_until date) RETURNS SETOF date
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE n integer := 0; d date; month date;
BEGIN
  LOOP
    n := n + 1;
    EXIT WHEN n > 2000;
    IF p_frequency IN ('weekly', 'biweekly') THEN
      d := p_first + CASE WHEN p_frequency = 'weekly' THEN 7 ELSE 14 END * n;
    ELSE
      month := (date_trunc('month', p_first::timestamp) + make_interval(months => n))::date;
      EXIT WHEN month > p_until;
      d := public.events_series_day(p_frequency, p_first, month);
    END IF;
    EXIT WHEN d > p_until;
    RETURN NEXT d;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.events_series_dates(text, date, date) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.events_series_of(p_event public.events) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('id', s.id, 'frequency', s.frequency, 'until', s.until_date, 'changed', p_event.series_changed, 'root', p_event.series_root,
    -- How many dates are still to come, for the one row a list shows.
    'dates', (SELECT count(*) FROM public.events e WHERE e.tenant_id = p_event.tenant_id AND e.series_root = p_event.series_root AND e.ends_at > clock_timestamp()
      AND e.status <> 'cancelled' AND (e.status = 'published' OR e.status = p_event.status)))
  FROM public.event_series s WHERE s.tenant_id = p_event.tenant_id AND s.id = p_event.series_id
$$;
REVOKE ALL ON FUNCTION public.events_series_of(public.events) FROM PUBLIC;
--> statement-breakpoint
-- Lists the date's page like the source's. A new row gets its own address; an existing address never changes.
CREATE FUNCTION public.events_series_listing(p_source public.events, p_target public.events) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE base text := trim(BOTH '-' FROM left(regexp_replace(lower(p_target.title), '[^a-z0-9]+', '-', 'g'), 60));
BEGIN
  IF base = '' THEN base := 'event'; END IF;
  INSERT INTO public.event_public_pages(tenant_id, event_id, slug, listed, online, show_location)
    SELECT p_target.tenant_id, p_target.id, base || '-' || left(replace(p_target.id::text, '-', ''), 6), p.listed, p.online, p.show_location
    FROM public.event_public_pages p WHERE p.tenant_id = p_source.tenant_id AND p.event_id = p_source.id
    ON CONFLICT (tenant_id, event_id) DO UPDATE SET listed = excluded.listed, online = excluded.online, show_location = excluded.show_location, updated_at = now();
END $$;
REVOKE ALL ON FUNCTION public.events_series_listing(public.events, public.events) FROM PUBLIC;
--> statement-breakpoint
-- Placements change only where they differ: a placement that stays keeps its id, so the answers given through it stay valid.
CREATE FUNCTION public.events_series_placements(p_source public.events, p_target public.events) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  DELETE FROM public.community_event_links l WHERE l.tenant_id = p_target.tenant_id AND l.event_id = p_target.id
    AND NOT EXISTS (SELECT FROM public.community_event_links s WHERE s.tenant_id = p_source.tenant_id AND s.event_id = p_source.id AND s.community_id = l.community_id);
  INSERT INTO public.community_event_links(tenant_id, event_id, community_id)
    SELECT p_target.tenant_id, p_target.id, s.community_id FROM public.community_event_links s
    WHERE s.tenant_id = p_source.tenant_id AND s.event_id = p_source.id
    ON CONFLICT (tenant_id, event_id, community_id) DO NOTHING;
$$;
REVOKE ALL ON FUNCTION public.events_series_placements(public.events, public.events) FROM PUBLIC;
--> statement-breakpoint
-- One more date of a series, at the same wall clock time as the source on p_date: across a clock change the local time stays and the instant moves.
CREATE FUNCTION public.events_series_copy(p_source public.events, p_series uuid, p_root uuid, p_date date, p_actor text) RETURNS uuid
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE local_start timestamp := p_source.starts_at AT TIME ZONE p_source.time_zone;
  local_length interval := (p_source.ends_at AT TIME ZONE p_source.time_zone) - (p_source.starts_at AT TIME ZONE p_source.time_zone);
  start_at timestamptz; end_at timestamptz; made public.events; published boolean;
BEGIN
  start_at := (p_date + local_start::time) AT TIME ZONE p_source.time_zone;
  end_at := (p_date + local_start::time + local_length) AT TIME ZONE p_source.time_zone;
  IF end_at <= start_at THEN end_at := start_at + (p_source.ends_at - p_source.starts_at); END IF;
  -- A date that is already over is not made.
  IF end_at <= clock_timestamp() THEN RETURN NULL; END IF;
  published := p_source.status = 'published';
  INSERT INTO public.events(tenant_id, id, title, description, location, time_zone, starts_at, ends_at, capacity, waitlist_enabled, reminder_minutes,
      status, published_at, created_by, series_id, series_date, series_root)
    VALUES (p_source.tenant_id, gen_random_uuid(), p_source.title, p_source.description, p_source.location, p_source.time_zone, start_at, end_at,
      p_source.capacity, p_source.waitlist_enabled, p_source.reminder_minutes, CASE WHEN published THEN 'published' ELSE 'draft' END,
      CASE WHEN published THEN clock_timestamp() END, p_actor, p_series, p_date, p_root)
    ON CONFLICT (tenant_id, series_id, series_date) DO NOTHING RETURNING * INTO made;
  IF made.id IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.event_join_links(tenant_id, event_id, url, window_minutes)
    SELECT made.tenant_id, made.id, l.url, l.window_minutes FROM public.event_join_links l
    WHERE l.tenant_id = p_source.tenant_id AND l.event_id = p_source.id;
  PERFORM public.events_series_placements(p_source, made);
  PERFORM public.events_series_listing(p_source, made);
  PERFORM public.events_record(made, p_actor, 'create');
  RETURN made.id;
END $$;
REVOKE ALL ON FUNCTION public.events_series_copy(public.events, uuid, uuid, date, text) FROM PUBLIC;
--> statement-breakpoint
-- Makes the dates that are due: after the last one made, up to 12 months ahead and the end date, at most 60 still to come. The caller holds the series
-- row lock, and (series, day) is unique, so two openings cannot make a date twice. A new date follows the latest date that runs as the series does.
CREATE FUNCTION public.events_series_extend(p_tenant uuid, p_series uuid, p_actor text) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE series public.event_series; template public.events; next_day date; made uuid; made_list jsonb := '[]'; room integer; horizon date;
BEGIN
  SELECT * INTO series FROM public.event_series s WHERE s.tenant_id = p_tenant AND s.id = p_series FOR UPDATE;
  SELECT * INTO template FROM public.events e WHERE e.tenant_id = p_tenant AND e.series_id = p_series AND e.status <> 'cancelled'
    ORDER BY e.series_changed, e.series_date DESC, e.id LIMIT 1;
  IF series.id IS NULL OR template.id IS NULL THEN RETURN made_list; END IF;
  horizon := ((clock_timestamp() AT TIME ZONE template.time_zone)::date + interval '12 months')::date;
  IF series.until_date IS NOT NULL THEN horizon := least(horizon, series.until_date); END IF;
  SELECT 60 - count(*) INTO room FROM public.events e WHERE e.tenant_id = p_tenant AND e.series_id = p_series AND e.status <> 'cancelled' AND e.ends_at > clock_timestamp();
  -- A monthly rule makes one date a month, so it goes on from the month after the last one.
  FOR next_day IN SELECT d FROM public.events_series_dates(series.frequency, series.anchor_date, horizon) d
      WHERE CASE WHEN series.frequency LIKE 'monthly%' THEN date_trunc('month', d::timestamp) > date_trunc('month', series.made_through::timestamp) ELSE d > series.made_through END
      ORDER BY d LOOP
    EXIT WHEN room <= 0;
    made := public.events_series_copy(template, p_series, template.series_root, next_day, p_actor);
    IF made IS NOT NULL THEN made_list := made_list || to_jsonb(made); room := room - 1; END IF;
    series.made_through := next_day;
  END LOOP;
  UPDATE public.event_series SET made_through = series.made_through WHERE tenant_id = p_tenant AND id = p_series;
  RETURN made_list;
END $$;
REVOKE ALL ON FUNCTION public.events_series_extend(uuid, uuid, text) FROM PUBLIC;
--> statement-breakpoint
-- A date edited on its own is remembered, so a change to the series never overwrites it. Series changes set app.series_write and are not marked.
CREATE FUNCTION public.events_series_mark() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF OLD.series_id IS NOT NULL AND coalesce(current_setting('app.series_write', true), '') <> 'on'
     AND (NEW.title, NEW.description, NEW.location, NEW.time_zone, NEW.starts_at, NEW.ends_at, NEW.capacity, NEW.reminder_minutes, NEW.waitlist_enabled)
       IS DISTINCT FROM (OLD.title, OLD.description, OLD.location, OLD.time_zone, OLD.starts_at, OLD.ends_at, OLD.capacity, OLD.reminder_minutes, OLD.waitlist_enabled) THEN
    NEW.series_changed := true;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.events_series_mark() FROM PUBLIC;
CREATE TRIGGER events_series_mark BEFORE UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.events_series_mark();
--> statement-breakpoint
-- Every change to more than one date. "upcoming" below means not ended and not cancelled: a date that is over keeps its record.
CREATE FUNCTION public.events_series_perform(p_tenant uuid, p_event uuid, p_action text, p_input jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
  missing jsonb := '{"outcome":"not_found"}'; stale jsonb := '{"outcome":"conflict"}'; invalid jsonb := '{"outcome":"invalid"}';
  pivot public.events; series public.event_series; item public.events; moment timestamptz;
  expected integer; frequency text; until_day date; first_day date; made_list jsonb := '[]'; changed integer := 0; scope text; preview boolean;
  new_title text; new_description text; new_location text; new_capacity integer; new_reminder integer; new_queue boolean; new_zone text;
  new_start timestamptz; new_end timestamptz; new_local timestamp; new_length interval; old_local timestamp; old_length interval; day_shift integer;
  zone_changed boolean; time_changed boolean; length_changed boolean; join_changed boolean; new_url text; new_window integer; old_link record;
  item_local timestamp; item_start timestamptz; item_end timestamptz; item_zone text; item_length interval; other record; answer jsonb;
  targets uuid[]; cancelled uuid[] := '{}'; skipped integer := 0; full_count integer := 0; differs boolean;
  by_rule boolean; month_shift integer := 0; slot date; plan jsonb := '[]'; step jsonb; moves jsonb := '[]';
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR p_action IS NULL
     OR p_action NOT IN ('info', 'create', 'extend', 'extend_all', 'update', 'cancel', 'publish', 'share', 'rsvp_all') THEN RETURN missing; END IF;
  IF p_action <> 'info' AND NOT public.account_lock_present(actor) THEN RETURN missing; END IF;

  -- One answer for every date still to come that this person may answer, each under the ordinary rules of its own date.
  IF p_action = 'rsvp_all' THEN
    SELECT * INTO pivot FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event;
    IF pivot.series_id IS NULL OR p_input->>'state' IS NULL OR p_input->>'state' NOT IN ('going', 'maybe', 'not_going')
       OR public.events_sources(p_tenant, p_event, actor, clock_timestamp()) = '{}'::jsonb THEN RETURN missing; END IF;
    FOR item IN SELECT * FROM public.events e WHERE e.tenant_id = p_tenant AND e.series_root = pivot.series_root AND e.status = 'published' AND e.ends_at > clock_timestamp()
        ORDER BY e.series_date, e.id LOOP
      answer := public.events_perform(p_tenant, item.id, 'rsvp', jsonb_build_object('state', p_input->>'state',
        'expectedVersion', coalesce((SELECT r.version FROM public.event_rsvps r WHERE r.tenant_id = p_tenant AND r.event_id = item.id AND r.user_id = actor), 0)));
      IF answer->>'outcome' = 'ok' THEN changed := changed + 1; ELSIF answer->>'outcome' = 'full' THEN full_count := full_count + 1; END IF;
    END LOOP;
    RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('answered', changed, 'full', full_count));
  END IF;

  PERFORM 1 FROM public.workspace_members w WHERE w.tenant_id = p_tenant AND w.user_id = actor FOR SHARE;
  IF NOT public.events_is_manager(p_tenant, actor) THEN RETURN missing; END IF;

  IF p_action = 'extend_all' THEN
    FOR other IN SELECT s.id FROM public.event_series s WHERE s.tenant_id = p_tenant
        AND (s.until_date IS NULL OR s.until_date > s.made_through) AND s.made_through < (current_date + interval '12 months')::date ORDER BY s.id LIMIT 200 LOOP
      made_list := made_list || public.events_series_extend(p_tenant, other.id, actor);
    END LOOP;
    RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('created', made_list));
  END IF;

  SELECT * INTO pivot FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event;
  IF pivot.id IS NULL THEN RETURN missing; END IF;
  scope := p_input->>'scope';

  IF p_action = 'info' THEN
    SELECT * INTO series FROM public.event_series s WHERE s.tenant_id = p_tenant AND s.id = pivot.series_id;
    IF series.id IS NULL THEN RETURN jsonb_build_object('outcome', 'ok', 'data', NULL); END IF;
    RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('id', series.id, 'frequency', series.frequency, 'until', series.until_date,
      'dates', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'startsAt', q.starts_at, 'timeZone', q.time_zone, 'status', q.status,
            'changed', q.series_changed, 'going', q.going) ORDER BY q.starts_at, q.id), '[]'::jsonb)
        FROM (SELECT e.id, e.starts_at, e.time_zone, e.status, e.series_changed,
            (SELECT count(*) FROM public.event_rsvps r WHERE r.tenant_id = e.tenant_id AND r.event_id = e.id AND r.state = 'going')::integer AS going
          FROM public.events e WHERE e.tenant_id = p_tenant AND e.series_root = pivot.series_root AND (e.ends_at > clock_timestamp() OR e.id = p_event)
          ORDER BY e.starts_at, e.id LIMIT 130) q)));
  END IF;

  -- The dates of one repeating event are always locked in the same order, so two changes queue instead of deadlocking.
  IF pivot.series_id IS NOT NULL THEN
    PERFORM 1 FROM public.events e WHERE e.tenant_id = p_tenant AND e.series_root = pivot.series_root ORDER BY e.series_date, e.id FOR UPDATE;
  END IF;
  SELECT * INTO pivot FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event FOR UPDATE;
  SELECT * INTO series FROM public.event_series s WHERE s.tenant_id = p_tenant AND s.id = pivot.series_id FOR UPDATE;
  moment := clock_timestamp();
  expected := (p_input->>'version')::integer;

  IF p_action = 'create' THEN
    frequency := p_input->>'frequency';
    until_day := (p_input->>'until')::date;
    IF frequency IS NULL OR frequency NOT IN ('weekly', 'biweekly', 'monthly_date', 'monthly_weekday') THEN RETURN invalid; END IF;
    IF pivot.series_id IS NOT NULL THEN
      -- A repeated request answers with the series it made.
      IF series.frequency = frequency AND series.until_date IS NOT DISTINCT FROM until_day THEN
        RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('event', public.events_project(pivot, actor, moment), 'created', '[]'::jsonb));
      END IF;
      RETURN stale;
    END IF;
    IF pivot.version IS DISTINCT FROM expected OR pivot.status = 'cancelled' THEN RETURN stale; END IF;
    first_day := (pivot.starts_at AT TIME ZONE pivot.time_zone)::date;
    IF until_day IS NOT NULL AND (until_day > (first_day + interval '10 years')::date
       OR NOT EXISTS (SELECT FROM public.events_series_dates(frequency, first_day, until_day))) THEN RETURN invalid; END IF;
    INSERT INTO public.event_series(tenant_id, frequency, anchor_date, made_through, until_date)
      VALUES (p_tenant, frequency, first_day, first_day, until_day) RETURNING * INTO series;
    UPDATE public.events SET series_id = series.id, series_root = series.id, series_date = first_day, version = version + 1, updated_at = moment
      WHERE tenant_id = p_tenant AND id = p_event RETURNING * INTO pivot;
    PERFORM public.events_record(pivot, actor, 'update');
    made_list := public.events_series_extend(p_tenant, series.id, actor);
    RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('event', public.events_project(pivot, actor, moment), 'created', made_list));
  END IF;

  IF pivot.series_id IS NULL THEN RETURN missing; END IF;

  IF p_action = 'extend' THEN
    made_list := public.events_series_extend(p_tenant, series.id, actor);
    RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('created', made_list));
  END IF;

  IF p_action = 'share' THEN
    IF p_input->>'what' NOT IN ('listing', 'communities') THEN RETURN invalid; END IF;
    FOR item IN SELECT * FROM public.events e WHERE e.tenant_id = p_tenant AND e.series_root = pivot.series_root AND e.id <> p_event
        AND e.status <> 'cancelled' AND e.ends_at > moment ORDER BY e.series_date, e.id LOOP
      IF p_input->>'what' = 'listing' THEN PERFORM public.events_series_listing(pivot, item);
      ELSE PERFORM public.events_series_placements(pivot, item); END IF;
    END LOOP;
    RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('event', public.events_project(pivot, actor, moment), 'created', '[]'::jsonb));
  END IF;

  IF p_action = 'publish' THEN
    IF pivot.status = 'draft' AND pivot.version IS DISTINCT FROM expected THEN RETURN stale; END IF;
    FOR item IN SELECT * FROM public.events e WHERE e.tenant_id = p_tenant AND e.series_root = pivot.series_root AND e.status = 'draft' AND e.ends_at > moment
        ORDER BY e.series_date, e.id LOOP
      UPDATE public.events SET status = 'published', published_at = moment, version = version + 1, updated_at = moment
        WHERE tenant_id = p_tenant AND id = item.id RETURNING * INTO item;
      PERFORM public.events_record(item, actor, 'publish');
      changed := changed + 1;
    END LOOP;
    SELECT * INTO pivot FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event;
    RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('event', public.events_project(pivot, actor, moment), 'created', '[]'::jsonb, 'changed', changed));
  END IF;

  preview := coalesce((p_input->>'preview')::boolean, false);
  -- One date is only asked about here (who answered it); it is cancelled on its own, as any event.
  IF scope IS NULL OR expected IS NULL OR NOT (scope IN ('following', 'all') OR (scope = 'one' AND p_action = 'cancel' AND preview)) THEN RETURN invalid; END IF;

  IF p_action = 'cancel' THEN
    IF pivot.version <> expected AND NOT (pivot.status = 'cancelled' AND pivot.version = expected + 1) THEN RETURN stale; END IF;
    SELECT coalesce(array_agg(e.id ORDER BY e.series_date, e.id), '{}') INTO cancelled FROM public.events e WHERE e.tenant_id = p_tenant
      AND e.series_id = series.id AND e.status <> 'cancelled' AND e.ends_at > moment
      AND (scope = 'all' OR (scope = 'following' AND e.series_date >= pivot.series_date) OR e.id = p_event);
    IF preview THEN
      RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('changes', '[]'::jsonb, 'cancels', to_jsonb(cancelled), 'keeps', 0, 'moves', '[]'::jsonb,
        'people', (SELECT count(DISTINCT r.user_id) FROM public.event_rsvps r WHERE r.tenant_id = p_tenant AND r.event_id = ANY (cancelled) AND r.state <> 'not_going'),
        'answered', (SELECT count(DISTINCT r.event_id) FROM public.event_rsvps r WHERE r.tenant_id = p_tenant AND r.event_id = ANY (cancelled) AND r.state <> 'not_going')));
    END IF;
    FOR item IN SELECT * FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = ANY (cancelled) ORDER BY e.series_date, e.id LOOP
      UPDATE public.events SET status = 'cancelled', version = version + 1, updated_at = moment
        WHERE tenant_id = p_tenant AND id = item.id RETURNING * INTO item;
      PERFORM public.events_record(item, actor, 'cancel');
      changed := changed + 1;
    END LOOP;
    -- No more dates are made after the last one that stays.
    UPDATE public.event_series SET until_date = CASE WHEN scope = 'all' THEN anchor_date - 1 ELSE pivot.series_date - 1 END
      WHERE tenant_id = p_tenant AND id = series.id;
    SELECT * INTO pivot FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event;
    RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('event', public.events_project(pivot, actor, moment), 'created', '[]'::jsonb, 'changed', changed));
  END IF;

  -- update: only what differs from the edited date is carried over, and a date edited on its own is left as it is.
  IF pivot.version <> expected OR pivot.status = 'cancelled' THEN RETURN stale; END IF;
  new_title := btrim(p_input->>'title');
  new_description := coalesce(p_input->>'description', '');
  new_location := CASE WHEN p_input ? 'location' THEN nullif(btrim(p_input->>'location'), '') ELSE pivot.location END;
  new_capacity := (p_input->>'capacity')::integer;
  new_reminder := (p_input->>'reminderMinutes')::integer;
  new_queue := coalesce((p_input->>'waitlistEnabled')::boolean, pivot.waitlist_enabled);
  new_zone := p_input->>'timeZone';
  new_start := (p_input->>'startsAt')::timestamptz;
  new_end := (p_input->>'endsAt')::timestamptz;
  new_url := p_input->>'joinUrl';
  new_window := coalesce((p_input->>'joinWindowMinutes')::integer, (SELECT l.window_minutes FROM public.event_join_links l WHERE l.tenant_id = p_tenant AND l.event_id = p_event), 30);
  IF coalesce(length(new_title), 0) NOT BETWEEN 1 AND 120 OR length(new_description) > 4000 OR new_start IS NULL OR new_end IS NULL OR new_start >= new_end
     OR (new_capacity IS NOT NULL AND new_capacity < 1) OR (new_reminder IS NOT NULL AND new_reminder NOT BETWEEN 1 AND 10080) OR new_window NOT BETWEEN 0 AND 1440
     OR (new_location IS NOT NULL AND (length(new_location) > 240 OR new_location ~ '[[:cntrl:]]'))
     OR NOT EXISTS (SELECT FROM pg_timezone_names WHERE name = new_zone) THEN RETURN invalid; END IF;
  old_local := pivot.starts_at AT TIME ZONE pivot.time_zone;
  old_length := (pivot.ends_at AT TIME ZONE pivot.time_zone) - old_local;
  new_local := new_start AT TIME ZONE new_zone;
  new_length := (new_end AT TIME ZONE new_zone) - new_local;
  day_shift := new_local::date - old_local::date;
  zone_changed := new_zone <> pivot.time_zone;
  length_changed := new_length <> old_length;
  time_changed := zone_changed OR length_changed OR day_shift <> 0 OR new_local::time <> old_local::time;
  SELECT l.url, l.window_minutes INTO old_link FROM public.event_join_links l WHERE l.tenant_id = p_tenant AND l.event_id = p_event;
  join_changed := new_url IS DISTINCT FROM old_link.url OR (new_url IS NOT NULL AND new_window IS DISTINCT FROM old_link.window_minutes);
  -- A missing `until` keeps the end date; an explicit null removes it.
  until_day := CASE WHEN p_input ? 'until' THEN (p_input->>'until')::date ELSE series.until_date END;
  IF until_day IS DISTINCT FROM series.until_date AND until_day IS NOT NULL
     AND (until_day < new_local::date OR until_day > (series.anchor_date + interval '10 years')::date) THEN RETURN invalid; END IF;
  differs := time_changed OR join_changed OR until_day IS DISTINCT FROM series.until_date OR new_title <> pivot.title OR new_description <> pivot.description
    OR new_location IS DISTINCT FROM pivot.location OR new_capacity IS DISTINCT FROM pivot.capacity OR new_reminder IS DISTINCT FROM pivot.reminder_minutes
    OR new_queue <> pivot.waitlist_enabled;

  IF until_day IS DISTINCT FROM series.until_date AND until_day IS NOT NULL THEN
    SELECT coalesce(array_agg(e.id ORDER BY e.series_date, e.id), '{}') INTO cancelled FROM public.events e WHERE e.tenant_id = p_tenant AND e.series_id = series.id
      AND e.id <> p_event AND e.status <> 'cancelled' AND e.ends_at > moment AND (e.starts_at AT TIME ZONE e.time_zone)::date > until_day
      AND (scope = 'all' OR e.series_date >= pivot.series_date);
  END IF;
  SELECT coalesce(array_agg(e.id ORDER BY e.series_date, e.id) FILTER (WHERE NOT e.series_changed), '{}'), count(*) FILTER (WHERE e.series_changed)
    INTO targets, skipped FROM public.events e WHERE e.tenant_id = p_tenant AND e.series_id = series.id AND e.id <> p_event AND NOT e.id = ANY (cancelled)
    AND e.status <> 'cancelled' AND e.ends_at > moment AND (scope = 'all' OR e.series_date >= pivot.series_date);
  IF NOT (time_changed OR join_changed OR new_title <> pivot.title OR new_description <> pivot.description OR new_location IS DISTINCT FROM pivot.location
      OR new_capacity IS DISTINCT FROM pivot.capacity OR new_reminder IS DISTINCT FROM pivot.reminder_minutes OR new_queue <> pivot.waitlist_enabled) THEN
    targets := '{}'; skipped := 0;
  END IF;
  -- A monthly event moved to another day follows the new rule: each date is worked out again in its own month, so no month gets two.
  by_rule := series.frequency LIKE 'monthly%' AND day_shift <> 0;
  IF by_rule THEN
    month_shift := (extract(year FROM new_local)::integer - extract(year FROM pivot.series_date)::integer) * 12
      + extract(month FROM new_local)::integer - extract(month FROM pivot.series_date)::integer;
  END IF;
  -- Where every date goes, worked out once, shown in a preview and then written.
  FOR item IN SELECT * FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = ANY (targets || p_event)
      ORDER BY CASE WHEN month_shift > 0 THEN -(e.series_date - date '2000-01-01') ELSE e.series_date - date '2000-01-01' END, e.id LOOP
    slot := item.series_date;
    IF by_rule THEN
      slot := CASE WHEN item.id = p_event THEN new_local::date ELSE public.events_series_day(series.frequency, new_local::date,
        (date_trunc('month', item.series_date::timestamp) + make_interval(months => month_shift))::date) END;
    END IF;
    IF item.id = p_event THEN
      item_zone := new_zone; item_start := new_start; item_end := new_end;
    ELSIF time_changed THEN
      item_local := item.starts_at AT TIME ZONE item.time_zone;
      item_length := CASE WHEN length_changed THEN new_length ELSE (item.ends_at AT TIME ZONE item.time_zone) - item_local END;
      item_zone := CASE WHEN zone_changed THEN new_zone ELSE item.time_zone END;
      item_local := CASE WHEN by_rule THEN slot ELSE item_local::date + day_shift END
        + CASE WHEN new_local::time <> old_local::time THEN new_local::time ELSE item_local::time END;
      item_start := item_local AT TIME ZONE item_zone;
      item_end := (item_local + item_length) AT TIME ZONE item_zone;
      IF item_end <= item_start THEN item_end := item_start + (item.ends_at - item.starts_at); END IF;
    ELSE
      item_zone := item.time_zone; item_start := item.starts_at; item_end := item.ends_at;
    END IF;
    plan := plan || jsonb_build_object('id', item.id, 'zone', item_zone, 'start', item_start, 'end', item_end, 'slot', slot);
    IF day_shift <> 0 AND item.id <> p_event THEN
      moves := moves || jsonb_build_object('id', item.id, 'from', item.starts_at, 'to', item_start, 'timeZone', item_zone);
    END IF;
  END LOOP;
  IF preview THEN
    RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('changes', to_jsonb(targets), 'cancels', to_jsonb(cancelled), 'keeps', skipped,
      'moves', (SELECT coalesce(jsonb_agg(m ORDER BY (m->>'to')::timestamptz), '[]'::jsonb) FROM jsonb_array_elements(moves) m),
      'answered', (SELECT count(DISTINCT r.event_id) FROM public.event_rsvps r WHERE r.tenant_id = p_tenant AND r.event_id = ANY (targets || cancelled) AND r.state <> 'not_going')));
  END IF;

  -- Every date is checked before the first one is written.
  IF new_capacity IS NOT NULL AND new_capacity IS DISTINCT FROM pivot.capacity THEN
    IF EXISTS (SELECT FROM unnest(targets || p_event) AS t(id) WHERE new_capacity < public.events_occupied(p_tenant, t.id, moment)) THEN
      RETURN jsonb_build_object('outcome', 'full');
    END IF;
  END IF;

  -- "This and following" from a later date splits the series: the earlier dates keep their rule and end the day before.
  IF scope = 'following' AND differs AND EXISTS (SELECT FROM public.events e WHERE e.tenant_id = p_tenant AND e.series_id = series.id AND e.series_date < pivot.series_date) THEN
    INSERT INTO public.event_series(tenant_id, frequency, anchor_date, made_through, until_date)
      VALUES (p_tenant, series.frequency, series.anchor_date, series.made_through, series.until_date) RETURNING * INTO series;
    UPDATE public.event_series SET until_date = pivot.series_date - 1 WHERE tenant_id = p_tenant AND id = pivot.series_id;
    UPDATE public.events SET series_id = series.id WHERE tenant_id = p_tenant AND series_id = pivot.series_id AND series_date >= pivot.series_date;
    pivot.series_id := series.id;
  END IF;

  FOR step IN SELECT value FROM jsonb_array_elements(plan) LOOP
    SELECT * INTO item FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = (step->>'id')::uuid;
    item_zone := step->>'zone'; item_start := (step->>'start')::timestamptz; item_end := (step->>'end')::timestamptz; slot := (step->>'slot')::date;
    UPDATE public.events e SET
        title = CASE WHEN e.id = p_event OR new_title <> pivot.title THEN new_title ELSE e.title END,
        description = CASE WHEN e.id = p_event OR new_description <> pivot.description THEN new_description ELSE e.description END,
        location = CASE WHEN e.id = p_event OR new_location IS DISTINCT FROM pivot.location THEN new_location ELSE e.location END,
        capacity = CASE WHEN e.id = p_event OR new_capacity IS DISTINCT FROM pivot.capacity THEN new_capacity ELSE e.capacity END,
        reminder_minutes = CASE WHEN e.id = p_event OR new_reminder IS DISTINCT FROM pivot.reminder_minutes THEN new_reminder ELSE e.reminder_minutes END,
        waitlist_enabled = CASE WHEN e.id = p_event OR new_queue <> pivot.waitlist_enabled THEN new_queue ELSE e.waitlist_enabled END,
        time_zone = item_zone, starts_at = item_start, ends_at = item_end, version = e.version + 1, updated_at = moment,
        series_date = CASE WHEN EXISTS (SELECT FROM public.events o WHERE o.tenant_id = e.tenant_id AND o.series_id = e.series_id AND o.series_date = slot AND o.id <> e.id)
          THEN e.series_date ELSE slot END
      WHERE e.tenant_id = p_tenant AND e.id = item.id RETURNING * INTO item;
    IF join_changed THEN
      IF new_url IS NULL THEN
        DELETE FROM public.event_join_links l WHERE l.tenant_id = p_tenant AND l.event_id = item.id;
      ELSE
        INSERT INTO public.event_join_links(tenant_id, event_id, url, window_minutes) VALUES (p_tenant, item.id, new_url, new_window)
          ON CONFLICT (tenant_id, event_id) DO UPDATE SET url = excluded.url, window_minutes = excluded.window_minutes;
      END IF;
    END IF;
    PERFORM public.events_record(item, actor, 'update');
    changed := changed + 1;
  END LOOP;

  FOR item IN SELECT * FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = ANY (cancelled) ORDER BY e.series_date, e.id LOOP
    UPDATE public.events SET status = 'cancelled', version = version + 1, updated_at = moment
      WHERE tenant_id = p_tenant AND id = item.id RETURNING * INTO item;
    PERFORM public.events_record(item, actor, 'cancel');
  END LOOP;
  -- The rule moves with the dates, so the next ones are made on the new day.
  UPDATE public.event_series SET until_date = until_day,
      anchor_date = CASE WHEN by_rule THEN new_local::date ELSE anchor_date + day_shift END,
      made_through = CASE WHEN by_rule THEN public.events_series_day(series.frequency, new_local::date, (date_trunc('month', made_through::timestamp) + make_interval(months => month_shift))::date)
        ELSE made_through + day_shift END
    WHERE tenant_id = p_tenant AND id = series.id;
  made_list := public.events_series_extend(p_tenant, series.id, actor);
  SELECT * INTO pivot FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event;
  RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('event', public.events_project(pivot, actor, moment), 'created', made_list, 'changed', changed));
EXCEPTION WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow OR check_violation OR numeric_value_out_of_range THEN
  RETURN invalid;
END $$;
REVOKE ALL ON FUNCTION public.events_series_perform(uuid, uuid, text, jsonb) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.events_series_operate(p_tenant uuid, p_event uuid, p_action text, p_input jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous_tenant text := current_setting('app.events_tenant', true);
  previous_community text := current_setting('app.community_definer_tenant', true);
  previous_write text := current_setting('app.series_write', true);
  result jsonb;
BEGIN
  PERFORM set_config('app.events_tenant', coalesce(p_tenant::text, ''), true);
  PERFORM set_config('app.community_definer_tenant', coalesce(p_tenant::text, ''), true);
  PERFORM set_config('app.series_write', 'on', true);
  result := public.events_series_perform(p_tenant, p_event, p_action, p_input);
  PERFORM set_config('app.series_write', coalesce(previous_write, ''), true);
  PERFORM set_config('app.events_tenant', coalesce(previous_tenant, ''), true);
  PERFORM set_config('app.community_definer_tenant', coalesce(previous_community, ''), true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.events_series_operate(uuid, uuid, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.events_series_operate(uuid, uuid, text, jsonb) TO harvest_app;
--> statement-breakpoint
-- A date without its own picture shows the picture of another date of its series that the same people may see (published, or in the same state).
CREATE FUNCTION public.events_cover_of(p_event public.events) RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(p_event.cover_file_id, (SELECT e.cover_file_id FROM public.events e
    JOIN public.event_files f ON f.tenant_id = e.tenant_id AND f.event_id = e.id AND f.id = e.cover_file_id AND f.status = 'ready' AND f.retired_at IS NULL
    WHERE p_event.series_root IS NOT NULL AND e.tenant_id = p_event.tenant_id AND e.series_root = p_event.series_root
      AND (e.status = 'published' OR e.status = p_event.status)
    ORDER BY e.series_date, e.id LIMIT 1))
$$;
REVOKE ALL ON FUNCTION public.events_cover_of(public.events) FROM PUBLIC;
--> statement-breakpoint
-- What a visitor sees of a repeating event: how it repeats and the listed dates still to come. A cancelled date stays in the list, marked, without a page.
CREATE FUNCTION public.events_public_series(p_event public.events) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('repeats', s.frequency, 'dates', (SELECT coalesce(jsonb_agg(jsonb_build_object('slug', q.slug, 'startsAt', q.starts_at, 'cancelled', q.status = 'cancelled')
      ORDER BY q.starts_at, q.slug), '[]'::jsonb)
    FROM (SELECT p.slug, e.starts_at, e.status FROM public.events e JOIN public.event_public_pages p ON p.tenant_id = e.tenant_id AND p.event_id = e.id AND p.listed
      WHERE e.tenant_id = s.tenant_id AND e.series_root = p_event.series_root AND e.published_at IS NOT NULL AND e.status IN ('published', 'cancelled')
        AND e.ends_at > clock_timestamp()
      ORDER BY e.starts_at, p.slug LIMIT 60) q))
  FROM public.event_series s WHERE s.tenant_id = p_event.tenant_id AND s.id = p_event.series_id
$$;
REVOKE ALL ON FUNCTION public.events_public_series(public.events) FROM PUBLIC;
--> statement-breakpoint
-- A signed-in visitor's own answers to the listed dates still to come of the event behind a public address, so they are told before answering all of them.
CREATE FUNCTION public.event_public_answers(p_handle text, p_slug text) RETURNS jsonb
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
      WHERE e.tenant_id = page.tenant_id AND e.series_root = root AND e.status = 'published' AND e.ends_at > clock_timestamp();
  END IF;
  PERFORM public.bio_scope_restore(prior); PERFORM set_config('app.events_tenant', prior_events, true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.event_public_answers(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_public_answers(text, text) TO harvest_app;
--> statement-breakpoint
-- Changes to existing definers. Each anchor must occur exactly once, so a changed definition stops the migration instead of being patched wrongly.
DO $patch$
DECLARE patch record; definition text;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ('public.events_project(public.events,text,timestamptz)', $a$'coverFileId',p_event.cover_file_id,$a$,
      $b$'coverFileId',public.events_cover_of(p_event),'series',public.events_series_of(p_event),$b$),
    ('public.events_cover_perform(uuid,uuid,text,uuid,jsonb)', $a$AND event_id=p_event AND id=event.cover_file_id$a$,
      $b$AND id=public.events_cover_of(event)$b$),
    -- A series is one active event, however many dates it has.
    ('public.ministry_plan_count(uuid,text)', $a$SELECT count(*) INTO n FROM public.events WHERE$a$,
      $b$SELECT count(DISTINCT coalesce(series_root, id)) INTO n FROM public.events WHERE$b$),
    ('public.ministry_plan_event_status(uuid,uuid)', $a$SELECT e.status INTO status FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event;$a$,
      $b$SELECT CASE WHEN EXISTS (SELECT FROM public.events o WHERE o.tenant_id = e.tenant_id AND o.series_root = e.series_root AND o.status = 'published')
    THEN 'published' ELSE e.status END INTO status FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event;$b$),
    -- The public list shows a series once, at its next listed date.
    ('public.ministry_public_events(text,text)', $a$AND ((p_slug IS NULL AND e.ends_at > clock_timestamp()) OR p.slug = p_slug)$a$,
      $b$AND ((p_slug IS NULL AND e.ends_at > clock_timestamp() AND (e.series_root IS NULL OR NOT EXISTS (SELECT FROM public.events o
            JOIN public.event_public_pages op ON op.tenant_id = o.tenant_id AND op.event_id = o.id AND op.listed
            WHERE o.tenant_id = e.tenant_id AND o.series_root = e.series_root AND o.status = 'published' AND o.ends_at > clock_timestamp()
              AND (o.starts_at, o.id) < (e.starts_at, e.id)))) OR p.slug = p_slug)$b$),
    ('public.ministry_public_events(text,text)', $a$'listedAt', q.listed_at)$a$, $b$'listedAt', q.listed_at) || coalesce(q.series, '{}'::jsonb)$b$),
    ('public.ministry_public_events(text,text)', $a$p.created_at AS listed_at,$a$, $b$p.created_at AS listed_at, public.events_public_series(e) AS series,$b$)
  ) AS patches(signature, anchor, replacement) LOOP
    definition := pg_catalog.pg_get_functiondef(patch.signature::regprocedure);
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, patch.anchor, '')) <> pg_catalog.length(patch.anchor) THEN
      RAISE EXCEPTION 'expected one "%" in %', patch.anchor, patch.signature;
    END IF;
    EXECUTE pg_catalog.replace(definition, patch.anchor, patch.replacement);
  END LOOP;
END
$patch$;
