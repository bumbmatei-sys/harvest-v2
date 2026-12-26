-- The events list is read in pages of 100 after the last one shown, so a ministry with more events in a date range sees them all. Number provisional.
DO $$
DECLARE
  definition text := pg_catalog.pg_get_functiondef('public.events_perform(uuid,uuid,text,jsonb)'::regprocedure);
  anchor constant text := $a$ORDER BY e.starts_at,e.id LIMIT 100) q;$a$;
BEGIN
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'events list pages: unexpected body of events_perform'; END IF;
  EXECUTE pg_catalog.replace(definition, anchor, $b$AND (p_input->>'after' IS NULL OR (e.starts_at,e.id) > ((p_input->>'afterStartsAt')::timestamptz,(p_input->>'after')::uuid))
      $b$ || anchor);
END $$;
