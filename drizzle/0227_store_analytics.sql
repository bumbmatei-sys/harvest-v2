DO $$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.notification_area_lookup') || ',';
  addition constant text := quote_literal('app.store_analytics_tenant') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_get_functiondef(signature::regprocedure);
    IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN
      RAISE EXCEPTION 'expected one scope anchor in %', signature;
    END IF;
    EXECUTE replace(definition, anchor, anchor || addition);
  END LOOP;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  EXECUTE format($policy$CREATE POLICY store_analytics_member ON public.workspace_members FOR SELECT TO %I
    USING (tenant_id = nullif(current_setting('app.store_analytics_tenant', true), '')::uuid
      AND user_id = nullif(current_setting('app.user_id', true), ''))$policy$, current_user);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.store_analytics(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
  prior_scope text := coalesce(current_setting('app.store_analytics_tenant', true), '');
  prior_catalog text := coalesce(current_setting('app.catalog_tenant', true), '');
  prior_community text := coalesce(current_setting('app.community_definer_tenant', true), '');
  through_day date := (statement_timestamp() AT TIME ZONE 'UTC')::date;
  start_day date := through_day - 29;
  result jsonb;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL
    OR p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid THEN RETURN NULL; END IF;
  PERFORM set_config('app.store_analytics_tenant', p_tenant::text, true);
  IF EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor
      AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')) THEN
    PERFORM set_config('app.catalog_tenant', p_tenant::text, true);
    PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
    WITH activity AS (
      SELECT i.id, i.title, CASE WHEN i.kind = 'course' THEN 'course' ELSE 'product' END AS kind,
        (e.enrolled_at AT TIME ZONE 'UTC')::date AS day
      FROM public.catalog_enrolments e JOIN public.catalog_items i ON i.tenant_id = e.tenant_id AND i.id = e.item_id
      WHERE e.tenant_id = p_tenant AND e.enrolled_at >= start_day::timestamp AT TIME ZONE 'UTC'
        AND e.enrolled_at < (through_day + 1)::timestamp AT TIME ZONE 'UTC'
      UNION ALL
      SELECT c.id, c.name, 'community', (m.joined_at AT TIME ZONE 'UTC')::date
      FROM public.community_memberships m JOIN public.communities c ON c.tenant_id = m.tenant_id AND c.id = m.community_id
      WHERE m.tenant_id = p_tenant AND m.joined_at >= start_day::timestamp AT TIME ZONE 'UTC'
        AND m.joined_at < (through_day + 1)::timestamp AT TIME ZONE 'UTC'
    ), cells AS (
      SELECT id, title, kind, day, count(*) AS n FROM activity GROUP BY id, title, kind, day
    ), by_day AS (
      SELECT s.day::date AS day, CASE WHEN bool_or(c.n < 5) THEN NULL ELSE coalesce(sum(c.n), 0) END AS count
      FROM generate_series(start_day::timestamp, through_day::timestamp, interval '1 day') s(day)
      LEFT JOIN cells c ON c.day = s.day::date GROUP BY s.day
    ), by_item AS (
      SELECT id, title, kind, CASE WHEN bool_or(n < 5) THEN NULL ELSE sum(n) END AS count
      FROM cells GROUP BY id, title, kind
    )
    -- Both projections withhold margins that contain a small cell, so subtracting one margin from another cannot recover it.
    SELECT jsonb_build_object('from', start_day, 'through', through_day,
      'days', (SELECT jsonb_agg(d ORDER BY d.day) FROM by_day d),
      'items', coalesce((SELECT jsonb_agg(i ORDER BY i.kind, i.title, i.id) FROM by_item i), '[]'::jsonb))
    INTO result;
  END IF;
  PERFORM set_config('app.catalog_tenant', prior_catalog, true);
  PERFORM set_config('app.community_definer_tenant', prior_community, true);
  PERFORM set_config('app.store_analytics_tenant', prior_scope, true);
  RETURN result;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.store_analytics(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.store_analytics(uuid) TO harvest_app;
