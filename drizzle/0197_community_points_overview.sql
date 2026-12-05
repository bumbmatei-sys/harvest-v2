-- C19 screens: two read-only answers the points and challenges screens need and the 0148 report cannot give. Hand-written; the snapshot is a
-- copy of the previous one because no table changes. No table, no grant on a table and no policy is added; the internal helpers keep their
-- 0148 rules (a post or reply Harvest hid, removed or held counts for nothing).
--   summary  the member's own lifetime points, level and the next threshold (the leaderboard lists only the top 100 for a period).
--   days     activity per UTC day over the current and the two previous calendar years, for the activity heat map:
--            scope member    one member's own days, for any active member of the community; a member a host hid from the points
--                            lists shows nothing to other members (hosts and the member see the real days);
--            scope community every active member's days together, for owners, admins and moderators only; members a host hid are left out.
-- Both need the points switch to be on, and answer the same "not found" as the report to anyone who is not an active member.
CREATE FUNCTION public.community_points_overview_scoped(p_tenant uuid, p_community uuid, p_actor text, p_action text, p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor_role text;
  prefs public.community_point_settings;
  target text;
  lifetime bigint;
  moment timestamptz := statement_timestamp();
  window_start date := make_date((extract(year FROM (moment AT TIME ZONE 'UTC')))::int - 2, 1, 1);
  result jsonb;
  missing constant jsonb := '{"outcome":"not_found"}';
BEGIN
  IF p_actor IS NULL OR p_action NOT IN ('summary', 'days') OR NOT EXISTS (SELECT 1 FROM public.communities c
    WHERE c.tenant_id = p_tenant AND c.id = p_community AND c.status = 'published') THEN RETURN missing; END IF;
  SELECT m.role INTO actor_role FROM public.community_memberships m
    WHERE m.tenant_id = p_tenant AND m.community_id = p_community AND m.user_id = p_actor AND m.status = 'active';
  IF actor_role IS NULL THEN RETURN missing; END IF;
  SELECT s.* INTO prefs FROM public.community_point_settings s WHERE s.tenant_id = p_tenant AND s.community_id = p_community;
  IF NOT FOUND OR NOT prefs.enabled THEN RETURN missing; END IF;

  IF p_action = 'summary' THEN
    SELECT coalesce(sum(CASE a.action WHEN 'post' THEN prefs.post_points WHEN 'reply' THEN prefs.reply_points
      WHEN 'lesson' THEN prefs.lesson_points ELSE prefs.event_points END), 0) INTO lifetime
      FROM public.community_point_activity(p_tenant, p_community, p_actor) a WHERE a.occurred_at <= moment;
    RETURN jsonb_build_object('outcome', 'ok', 'points', lifetime,
      'level', 1 + (SELECT count(*) FROM unnest(prefs.thresholds) t(threshold) WHERE t.threshold <= lifetime),
      'previousAt', (SELECT coalesce(max(t.threshold), 0) FROM unnest(prefs.thresholds) t(threshold) WHERE t.threshold <= lifetime),
      'nextAt', (SELECT min(t.threshold) FROM unnest(prefs.thresholds) t(threshold) WHERE t.threshold > lifetime));
  END IF;

  IF p_input->>'scope' = 'community' THEN
    IF actor_role NOT IN ('owner', 'admin', 'moderator') THEN RETURN missing; END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('date', x.day, 'count', x.total) ORDER BY x.day), '[]'::jsonb) INTO result FROM (
      SELECT (a.occurred_at AT TIME ZONE 'UTC')::date AS day, count(*)::int AS total
      FROM public.community_point_activity(p_tenant, p_community) a
      JOIN public.community_memberships m ON m.tenant_id = p_tenant AND m.community_id = p_community AND m.user_id = a.user_id AND m.status = 'active'
      WHERE a.occurred_at <= moment AND (a.occurred_at AT TIME ZONE 'UTC')::date >= window_start
        AND NOT EXISTS (SELECT 1 FROM public.community_points_hidden_members h
          WHERE h.tenant_id = p_tenant AND h.community_id = p_community AND h.user_id = a.user_id)
      GROUP BY 1) x;
    RETURN jsonb_build_object('outcome', 'ok', 'visible', true, 'days', result);
  END IF;

  target := p_input->>'userId';
  IF target IS NULL OR NOT EXISTS (SELECT 1 FROM public.community_memberships m WHERE m.tenant_id = p_tenant AND m.community_id = p_community
    AND m.user_id = target AND m.status = 'active') THEN RETURN missing; END IF;
  IF target <> p_actor AND actor_role NOT IN ('owner', 'admin', 'moderator') AND EXISTS (SELECT 1 FROM public.community_points_hidden_members h
    WHERE h.tenant_id = p_tenant AND h.community_id = p_community AND h.user_id = target) THEN
    RETURN jsonb_build_object('outcome', 'ok', 'visible', false, 'days', '[]'::jsonb);
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('date', x.day, 'count', x.total) ORDER BY x.day), '[]'::jsonb) INTO result FROM (
    SELECT (a.occurred_at AT TIME ZONE 'UTC')::date AS day, count(*)::int AS total
    FROM public.community_point_activity(p_tenant, p_community, target) a
    WHERE a.occurred_at <= moment AND (a.occurred_at AT TIME ZONE 'UTC')::date >= window_start
    GROUP BY 1) x;
  RETURN jsonb_build_object('outcome', 'ok', 'visible', true, 'days', result);
END $$;
REVOKE ALL ON FUNCTION public.community_points_overview_scoped(uuid, uuid, text, text, jsonb) FROM PUBLIC, harvest_app;
--> statement-breakpoint
CREATE FUNCTION public.community_points_overview(p_tenant uuid, p_community uuid, p_action text, p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior jsonb; result jsonb;
BEGIN
  prior := public.blog_scope_clear();
  PERFORM set_config('app.points_tenant', coalesce(p_tenant::text,''), true);
  PERFORM set_config('app.points_community', coalesce(p_community::text,''), true);
  result := public.community_points_overview_scoped(p_tenant, p_community, actor, p_action, p_input);
  PERFORM public.blog_scope_restore(prior);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.community_points_overview(uuid, uuid, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_points_overview(uuid, uuid, text, jsonb) TO harvest_app;
