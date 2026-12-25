-- U09-07 totals report: counts per calendar month for Harvest staff. Built but off (HARVEST_TOTALS_REPORT); turn on only after the privacy review.
-- A month is counted once, 30 days after it ended, at the first staff opening after that, and never again: two openings cannot be compared.
-- Only suppressed values are stored or leave the database: a group under 10 is 'few', and a number that would let a smaller group be worked out is 'hidden'.
-- The definer runs as the migration owner under forced row security: its own read policies, open only while it says so.
DO $$ DECLARE open text := $on$ current_setting('app.first_week_totals', true) = 'on' $on$; name text; BEGIN
  FOREACH name IN ARRAY ARRAY['workspaces', 'ministry_first_steps', 'onboarding_resume', 'user_profiles'] LOOP
    EXECUTE format('CREATE POLICY first_week_totals ON public.%I FOR SELECT TO %I USING (%s)', name, current_user, open);
  END LOOP;
END $$;--> statement-breakpoint
DO $$ DECLARE fn text; def text; anchor constant text := quote_literal('app.author_read') || ',';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, anchor, '')) <> length(anchor) OR position('app.first_week_totals' IN def) > 0 THEN
      RAISE EXCEPTION 'first week totals: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, anchor, anchor || quote_literal('app.first_week_totals') || ',');
  END LOOP;
END $$;--> statement-breakpoint
CREATE FUNCTION public.first_week_cell(p_count bigint, p_shown boolean) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN p_count < 10 THEN to_jsonb('few'::text) WHEN NOT p_shown THEN to_jsonb('hidden'::text) ELSE to_jsonb(p_count) END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.first_week_cell(bigint, boolean) FROM PUBLIC;--> statement-breakpoint
CREATE TABLE "platform_first_week_months" (
	"month" date PRIMARY KEY NOT NULL,
	"totals" jsonb NOT NULL,
	"counted_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
-- No application grant and no update or delete policy: a stored month cannot be changed.
DO $$ DECLARE open text := $on$ current_setting('app.first_week_totals', true) = 'on' $on$; BEGIN
  ALTER TABLE public.platform_first_week_months ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.platform_first_week_months FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON public.platform_first_week_months FROM PUBLIC, harvest_app;
  EXECUTE format('CREATE POLICY first_week_read ON public.platform_first_week_months FOR SELECT TO %I USING (%s)', current_user, open);
  EXECUTE format('CREATE POLICY first_week_write ON public.platform_first_week_months FOR INSERT TO %I WITH CHECK (%s)', current_user, open);
END $$;--> statement-breakpoint
CREATE FUNCTION public.platform_first_week_totals() RETURNS jsonb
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
    SELECT date_trunc('month', w.created_at AT TIME ZONE 'UTC') AS month, f.hidden_at IS NOT NULL AS hid, coalesce(f.steps_done, '[]'::jsonb) AS done,
      f.next_steps IS NOT NULL AS first_done, f.next_steps IS NOT NULL AND coalesce(f.steps_done, '[]'::jsonb) @> (f.next_steps -> 'steps') AS next_done
    FROM public.ministry_first_steps f JOIN public.workspaces w ON w.tenant_id = f.tenant_id),
  ministries AS (
    SELECT m.month, count(x.month) AS n, count(*) FILTER (WHERE x.first_done) AS f, count(*) FILTER (WHERE x.next_done) AS x, count(*) FILTER (WHERE x.hid) AS h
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
    'ministries', jsonb_build_object('created', public.first_week_cell(a.n, true), 'firstDone', public.first_week_cell(a.f, a.n - a.f >= 10),
      'nextDone', public.first_week_cell(a.x, a.n - a.x >= 10 AND NOT (a.f >= 10 AND a.n - a.f >= 10 AND a.f - a.x < 10)),
      'hid', public.first_week_cell(a.h, a.n - a.h >= 10), 'steps', s.cells),
    'people', jsonb_build_object('accounts', public.first_week_cell(b.n, true),
      'finished', public.first_week_cell(b.c, least(b.c, b.k, b.n - b.c - b.k) >= 10),
      'skipped', public.first_week_cell(b.k, least(b.c, b.k, b.n - b.c - b.k) >= 10)),
    'unfinished', q.cells)
  FROM ministries a JOIN people b ON b.month = a.month JOIN steps s ON s.month = a.month JOIN stopped q ON q.month = a.month
  ON CONFLICT (month) DO NOTHING;
  SELECT jsonb_build_object('months', jsonb_agg(s.totals || jsonb_build_object('month', to_char(s.month, 'YYYY-MM')) ORDER BY s.month DESC)) INTO result
  FROM (SELECT month, totals FROM public.platform_first_week_months ORDER BY month DESC LIMIT 6) s;
  PERFORM set_config('app.first_week_totals', '', true);
  PERFORM public.platform_staff_log(actor, 'totals.first_week', 'report', 'first_week', NULL);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_first_week_totals() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_first_week_totals() TO harvest_app;
