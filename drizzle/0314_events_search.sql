-- U03: the global search finds events of any date. The events tables have no grant to the app, so a definer function answers, with the same rights as
-- opening the event (events_perform 'get'): a manager of Events sees every event of the ministry; anyone else only a published event they are admitted to
-- through a live source (events_sources). At most 5 titles; upcoming first, then the most recent. Anyone else gets an empty list.
CREATE FUNCTION public.events_search(p_tenant uuid, p_q text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); needle text := lower(btrim(coalesce(p_q, '')));
  previous_tenant text := current_setting('app.events_tenant', true); previous_community text := current_setting('app.community_definer_tenant', true);
  moment timestamptz := statement_timestamp(); is_manager boolean; result jsonb;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR length(needle) < 2 OR length(needle) > 100 THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
  is_manager := public.events_is_manager(p_tenant, actor);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title) ORDER BY r.rank), '[]'::jsonb) INTO result FROM (
    SELECT q.id, q.title, row_number() OVER (ORDER BY (q.ends_at < moment), CASE WHEN q.ends_at >= moment THEN q.starts_at END, q.starts_at DESC, q.id) AS rank
      FROM public.events q
      WHERE q.tenant_id = p_tenant AND position(needle in lower(q.title)) > 0
        AND (is_manager OR (q.published_at IS NOT NULL AND public.events_sources(p_tenant, q.id, actor, moment) <> '{}'::jsonb))
      ORDER BY rank LIMIT 5) r;
  PERFORM set_config('app.events_tenant', coalesce(previous_tenant, ''), true);
  PERFORM set_config('app.community_definer_tenant', coalesce(previous_community, ''), true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.events_search(uuid, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.events_search(uuid, text) TO harvest_app;
