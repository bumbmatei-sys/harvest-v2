-- The public name and addresses staff approved (0288) are kept only while they can still matter: once a church has left the directory and that approval
-- is older than 12 months and 30 days (or there is none), the existing retention worker empties them. A later claim then waits for staff again.
DO $$
DECLARE
  prior text := current_setting('app.retention_jobs', true);
  definition text := pg_get_functiondef('public.retention_rule_batch(text,integer)'::regprocedure);
  anchor constant text := $anchor$WHEN 'retention_run_logs' THEN$anchor$;
  addition constant text := $sql$WHEN 'church_listing_facts' THEN
    WITH candidates AS (
      SELECT tenant_id FROM public.church_directory_entries
      WHERE NOT opted_in AND verified_facts IS NOT NULL AND (verified_at IS NULL OR verified_at <= now() - interval '12 months 30 days')
      ORDER BY tenant_id LIMIT p_limit FOR UPDATE SKIP LOCKED
    )
    UPDATE public.church_directory_entries e SET verified_facts = NULL FROM candidates c WHERE e.tenant_id = c.tenant_id;
    GET DIAGNOSTICS anonymised = ROW_COUNT;
  $sql$;
BEGIN
  IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN
    RAISE EXCEPTION 'church listing facts: expected one retention rule anchor';
  END IF;
  EXECUTE replace(definition, anchor, addition || anchor);
  -- The worker reaches only entries that have left the directory, and can only leave them without facts.
  EXECUTE format($p$CREATE POLICY church_facts_retention ON public.church_directory_entries TO %I
    USING (session_user = 'harvest_worker' AND current_setting('app.retention_jobs', true) = 'on' AND NOT opted_in)
    WITH CHECK (session_user = 'harvest_worker' AND current_setting('app.retention_jobs', true) = 'on' AND NOT opted_in AND verified_facts IS NULL)$p$, current_user);
  PERFORM set_config('app.retention_jobs', 'on', true);
  INSERT INTO public.retention_rule_status(rule, interval_hours) VALUES ('church_listing_facts', 24);
  PERFORM set_config('app.retention_jobs', coalesce(prior, ''), true);
END $$;
