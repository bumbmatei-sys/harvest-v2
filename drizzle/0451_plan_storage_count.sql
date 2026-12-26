-- The plan's storage meter counts every kind of stored file the way the storage limit does, leaving out blocked uploads and ones never
-- finished. Number provisional.
DO $$
DECLARE body text := pg_catalog.pg_get_functiondef('public.storage_objects()'::regprocedure);
  anchor constant text := 'CASE WHEN o.status = ''deleted'' THEN false';
BEGIN
  IF length(body) - length(replace(body, anchor, '')) <> length(anchor) THEN RAISE EXCEPTION 'storage_objects anchor missing'; END IF;
  EXECUTE pg_catalog.replace(body, anchor, anchor || ' WHEN o.status = ''quarantined'' AND pg_catalog.current_setting(''app.ministry_plan_count'', true) = ''on'' THEN false');
END $$;--> statement-breakpoint
DO $$
DECLARE body text := pg_catalog.pg_get_functiondef('public.ministry_plan_count(uuid,text)'::regprocedure);
  anchor constant text := 'SELECT coalesce(sum(size), 0) INTO n FROM public.files WHERE tenant_id = p_tenant AND status <> ''deleted'';';
BEGIN
  IF length(body) - length(replace(body, anchor, '')) <> length(anchor) THEN RAISE EXCEPTION 'ministry_plan_count anchor missing'; END IF;
  EXECUTE pg_catalog.replace(body, anchor, $count$DECLARE counting text := coalesce(current_setting('app.storage_count', true), '');
    BEGIN
      PERFORM set_config('app.storage_count', 'on', true);
      SELECT coalesce(sum(o.size), 0) INTO n FROM public.storage_objects() o WHERE o.tenant_id = p_tenant AND o.counts;
      PERFORM set_config('app.storage_count', counting, true);
    END;$count$);
END $$;
