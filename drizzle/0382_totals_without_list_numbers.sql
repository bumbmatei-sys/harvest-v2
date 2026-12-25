-- The totals report no longer counts who reached or finished the second list: beside the single steps those two numbers hint at small groups.
-- Months already stored are read without them. Grants stay with the replaced function.
CREATE OR REPLACE FUNCTION public.platform_first_week_totals() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); latest timestamp; result jsonb;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF public.platform_staff_role(actor) IS NULL THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.first_week_totals', 'on', true);
  -- The newest month (UTC) that ended at least 30 days ago, and the five before it. Only months not stored yet are counted.
  latest := date_trunc('month', (now() AT TIME ZONE 'UTC') - interval '30 days') - interval '1 month';
  WITH months AS (
    SELECT g.month FROM generate_series(latest - interval '5 months', latest, interval '1 month') g(month)
    WHERE NOT EXISTS (SELECT 1 FROM public.platform_first_week_months s WHERE s.month = g.month::date)),
  made AS (
    SELECT date_trunc('month', w.created_at AT TIME ZONE 'UTC') AS month, f.hidden_at IS NOT NULL AS hid, coalesce(f.steps_done, '[]'::jsonb) AS done
    FROM public.ministry_first_steps f JOIN public.workspaces w ON w.tenant_id = f.tenant_id),
  ministries AS (
    SELECT m.month, count(x.month) AS n, count(*) FILTER (WHERE x.hid) AS h
    FROM months m LEFT JOIN made x ON x.month = m.month GROUP BY m.month),
  -- Steps that can only be done inside another one are left out (src/lib/first-steps.ts, containedSteps).
  steps AS (
    SELECT t.month, (SELECT jsonb_object_agg(k.step, public.first_week_cell(c.c, t.n - c.c >= 10))
      FROM unnest(ARRAY['people', 'form', 'team', 'event', 'ways', 'gift', 'receipt', 'community', 'page', 'course', 'partners', 'times', 'project']) k(step)
      CROSS JOIN LATERAL (SELECT count(*) AS c FROM made x WHERE x.month = t.month AND x.done ? k.step) c) AS cells
    FROM ministries t),
  people AS (
    SELECT m.month, count(u.id) AS n, count(u.id) FILTER (WHERE p.onboarding_completed_at IS NOT NULL) AS c,
      count(u.id) FILTER (WHERE p.onboarding_completed_at IS NULL AND p.onboarding_skipped_at IS NOT NULL) AS k
    FROM months m LEFT JOIN public.users u ON date_trunc('month', u.created_at AT TIME ZONE 'UTC') = m.month AND u.email NOT LIKE 'deleted-%@deleted.invalid'
    LEFT JOIN public.user_profiles p ON p.user_id = u.id GROUP BY m.month),
  stopped AS (
    SELECT m.month, (SELECT jsonb_object_agg(k.step, public.first_week_cell(c.c, true)) FROM unnest(ARRAY['type', 'goal', 'name', 'plan']) k(step)
      CROSS JOIN LATERAL (SELECT count(*) AS c FROM public.onboarding_resume r WHERE r.step = k.step AND date_trunc('month', r.updated_at AT TIME ZONE 'UTC') = m.month) c) AS cells
    FROM months m)
  INSERT INTO public.platform_first_week_months (month, totals)
  SELECT a.month::date, jsonb_build_object(
    'ministries', jsonb_build_object('created', public.first_week_cell(a.n, true),
      'hid', public.first_week_cell(a.h, a.n - a.h >= 10), 'steps', s.cells),
    'people', jsonb_build_object('accounts', public.first_week_cell(b.n, true),
      'finished', public.first_week_cell(b.c, least(b.c, b.k, b.n - b.c - b.k) >= 10),
      'skipped', public.first_week_cell(b.k, least(b.c, b.k, b.n - b.c - b.k) >= 10)),
    'unfinished', q.cells)
  FROM ministries a JOIN people b ON b.month = a.month JOIN steps s ON s.month = a.month JOIN stopped q ON q.month = a.month
  ON CONFLICT (month) DO NOTHING;
  SELECT jsonb_build_object('months', jsonb_agg((s.totals #- '{ministries,firstDone}' #- '{ministries,nextDone}') || jsonb_build_object('month', to_char(s.month, 'YYYY-MM')) ORDER BY s.month DESC)) INTO result
  FROM (SELECT month, totals FROM public.platform_first_week_months ORDER BY month DESC LIMIT 6) s;
  PERFORM set_config('app.first_week_totals', '', true);
  PERFORM public.platform_staff_log(actor, 'totals.first_week', 'report', 'first_week', NULL);
  RETURN result;
END $$;
