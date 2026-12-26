-- A project's report counts registrations as the check-in screen does: published events only, and people who still have a seat.
-- Store analytics and community visit counters count days in the ministry's time zone. Number provisional.
DO $$
DECLARE definition text; step record;
BEGIN
  FOR step IN SELECT * FROM (VALUES
    ('public.campaign_report_attendance(uuid,uuid)', $a$PERFORM set_config('app.events_tenant', p_tenant::text, true);$a$,
      $b$PERFORM set_config('app.events_tenant', p_tenant::text, true);
  PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);$b$, 1),
    ('public.campaign_report_attendance(uuid,uuid)', $a$count(*) FILTER (WHERE r.state = 'going'),$a$,
      $b$count(*) FILTER (WHERE r.state = 'going' AND public.event_rsvp_seated(r, clock_timestamp())),$b$, 1),
    ('public.campaign_report_attendance(uuid,uuid)', $a$WHERE l.tenant_id = p_tenant AND l.campaign_id = p_campaign;$a$,
      $b$JOIN public.events v ON v.tenant_id = l.tenant_id AND v.id = l.event_id AND v.status <> 'cancelled'
    WHERE l.tenant_id = p_tenant AND l.campaign_id = p_campaign;$b$, 1),
    ('public.campaign_report_attendance(uuid,uuid)', $a$PERFORM set_config('app.events_tenant', previous, true);$a$,
      $b$PERFORM set_config('app.events_tenant', previous, true);
  PERFORM set_config('app.community_definer_tenant', '', true);$b$, 1),
    ('public.store_analytics(uuid)', $a$through_day date := (statement_timestamp() AT TIME ZONE 'UTC')::date;$a$,
      $b$zone text := coalesce(nullif(current_setting('app.report_zone', true), ''), 'UTC');
  through_day date := (statement_timestamp() AT TIME ZONE coalesce(nullif(current_setting('app.report_zone', true), ''), 'UTC'))::date;$b$, 1),
    ('public.store_analytics(uuid)', $a$AT TIME ZONE 'UTC')::date AS day$a$, $b$AT TIME ZONE zone)::date AS day$b$, 1),
    ('public.store_analytics(uuid)', $a$(m.joined_at AT TIME ZONE 'UTC')::date$a$, $b$(m.joined_at AT TIME ZONE zone)::date$b$, 1),
    ('public.store_analytics(uuid)', $a$start_day::timestamp AT TIME ZONE 'UTC'$a$, $b$start_day::timestamp AT TIME ZONE zone$b$, 2),
    ('public.store_analytics(uuid)', $a$(through_day + 1)::timestamp AT TIME ZONE 'UTC'$a$, $b$(through_day + 1)::timestamp AT TIME ZONE zone$b$, 2),
    -- The function may read only what it names: let it see this community's ministry, for the zone.
    ('public.community_count_event(text,text)', $a$PERFORM set_config('app.community_stats_write', 'on', true);$a$,
      $b$PERFORM set_config('app.community_stats_write', 'on', true);
  PERFORM set_config('app.community_definer_tenant', c.tenant_id::text, true);$b$, 1),
    ('public.community_count_event(text,text)', $a$(now() at time zone 'UTC')::date$a$,
      $b$(now() at time zone coalesce((SELECT w.time_zone FROM public.workspaces w WHERE w.tenant_id = c.tenant_id), 'UTC'))::date$b$, 1)
  ) AS s(fn, anchor, wanted, times) LOOP
    definition := pg_catalog.pg_get_functiondef(step.fn::regprocedure);
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, step.anchor, '')) <> step.times * pg_catalog.length(step.anchor) THEN
      RAISE EXCEPTION 'report counts: unexpected body of % near %', step.fn, step.anchor; END IF;
    EXECUTE pg_catalog.replace(definition, step.anchor, step.wanted);
  END LOOP;
END $$;
