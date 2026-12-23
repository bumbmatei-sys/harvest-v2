-- Which of these events the caller may answer through their communities: the RSVP's own rule (published, and admitted through a live source, events_sources),
-- by event id. The personal app and the community screens use it to show an answer only where events_operate would take it; managing the ministry's events
-- does not admit anyone. Ids of other ministries, drafts and cancelled events are simply not returned.
CREATE FUNCTION public.events_answerable(p_tenant uuid, p_events uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior text := coalesce(current_setting('app.events_tenant', true), ''); moment timestamptz := clock_timestamp(); result jsonb;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR p_events IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
  SELECT coalesce(pg_catalog.jsonb_agg(e.id), '[]'::jsonb) INTO result FROM public.events e
    WHERE e.tenant_id = p_tenant AND e.id = ANY(p_events) AND e.status = 'published'
      AND public.events_sources(p_tenant, e.id, actor, moment) <> '{}'::jsonb;
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.events_tenant', prior, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.events_answerable(uuid, uuid[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.events_answerable(uuid, uuid[]) TO harvest_app;
