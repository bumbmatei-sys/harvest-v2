-- Live prayers follow the founder's decision G7 (27 Nov 2026): 30 days after closing and at most 90 days after sending; on the prayer wall 180 days.
-- Closed reports of the other kinds are removed 180 days after they are dealt with, as minister reports already are. Number provisional.
DO $$
DECLARE
  definition text := pg_catalog.pg_get_functiondef('public.community_live_prayer_decide(text,uuid,uuid,text)'::regprocedure);
  anchor constant text := $a$WHEN p_action IN ('archive','unpublish') THEN false ELSE prayer.on_wall END$a$;
BEGIN
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'prayer retention: unexpected body of community_live_prayer_decide'; END IF;
  -- Closing a request that is already closed moves nothing, so it cannot be kept longer by closing it again.
  EXECUTE pg_catalog.replace(definition, anchor, anchor || $b$,
    expires_at=CASE WHEN prayer.state='closed' THEN prayer.expires_at
      WHEN p_action='publish' THEN prayer.created_at + interval '4320 hours'
      WHEN p_action='unpublish' THEN prayer.created_at + interval '2160 hours'
      WHEN p_action='archive' THEN least(clock_timestamp() + interval '720 hours', prayer.created_at + interval '2160 hours')
      ELSE prayer.expires_at END$b$);
END $$;--> statement-breakpoint
DO $$
DECLARE
  prior text := current_setting('app.retention_jobs', true);
  definition text := pg_catalog.pg_get_functiondef('public.retention_rule_batch(text,integer)'::regprocedure);
  anchor constant text := $a$WHEN 'retention_run_logs' THEN$a$;
  report record;
  addition text := '';
BEGIN
  FOR report IN SELECT * FROM (VALUES
    ('community_reports', 'decided_at', $w$status <> 'open' AND $w$), ('community_harvest_reports', 'resolved_at', ''),
    ('discover_reports', 'resolved_at', ''), ('giving_reports', 'resolved_at', ''), ('church_listing_reports', 'resolved_at', '')
  ) AS r(name, dealt_with, extra) LOOP
    addition := addition || format($sql$WHEN %L THEN
    WITH candidates AS (
      SELECT id FROM public.%I WHERE %s%I <= now() - interval '180 days' ORDER BY %I, id LIMIT p_limit FOR UPDATE SKIP LOCKED
    )
    DELETE FROM public.%I r USING candidates c WHERE r.id = c.id;
    GET DIAGNOSTICS deleted = ROW_COUNT;
  $sql$, report.name, report.name, report.extra, report.dealt_with, report.dealt_with, report.name);
    -- The retention worker alone, and only for reports old enough to go.
    EXECUTE format($p$CREATE POLICY retention_old ON public.%I TO %I
      USING (session_user = 'harvest_worker' AND current_setting('app.retention_jobs', true) = 'on' AND %I <= now() - interval '180 days') WITH CHECK (false)$p$,
      report.name, current_user, report.dealt_with);
  END LOOP;
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'report retention: expected one retention rule anchor'; END IF;
  EXECUTE pg_catalog.replace(definition, anchor, addition || anchor);
  PERFORM set_config('app.retention_jobs', 'on', true);
  INSERT INTO public.retention_rule_status(rule, interval_hours)
    SELECT name, 24 FROM unnest(ARRAY['community_reports','community_harvest_reports','discover_reports','giving_reports','church_listing_reports']) AS name;
  PERFORM set_config('app.retention_jobs', coalesce(prior, ''), true);
END $$;
