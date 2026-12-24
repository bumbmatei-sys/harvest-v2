-- "Show in communities": which communities an event is shown in, for the ministry's own managers. The app role has no read on the table.
CREATE FUNCTION public.event_community_ids(p_tenant uuid, p_event uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior text := coalesce(current_setting('app.events_tenant', true), '');
  ids jsonb; missing jsonb := '{"outcome":"not_found"}';
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR p_event IS NULL THEN RETURN missing; END IF;
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  IF NOT public.events_is_manager(p_tenant, actor)
     OR NOT EXISTS (SELECT FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event) THEN
    PERFORM set_config('app.events_tenant', prior, true); RETURN missing;
  END IF;
  SELECT coalesce(jsonb_agg(l.community_id), '[]'::jsonb) INTO ids FROM public.community_event_links l WHERE l.tenant_id = p_tenant AND l.event_id = p_event;
  PERFORM set_config('app.events_tenant', prior, true);
  RETURN jsonb_build_object('outcome', 'ok', 'data', ids);
END $$;
REVOKE ALL ON FUNCTION public.event_community_ids(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_community_ids(uuid, uuid) TO harvest_app;
