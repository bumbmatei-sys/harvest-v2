-- Wave 1 / Point 57L: shared external connection pool (social + external blogs + distinct Office accounts + active ad accounts)
-- and two new meters: autoDmRuns (current UTC month) and managedAds (non-archived/non-deleted campaigns).
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['office_connections', 'ads_accounts', 'social_auto_dm_jobs', 'ads_campaigns'] LOOP
    EXECUTE format($p$DROP POLICY IF EXISTS ministry_plan_count_read ON public.%I$p$, tbl);
    EXECUTE format($p$CREATE POLICY ministry_plan_count_read ON public.%I FOR SELECT TO %I
      USING (current_setting('app.ministry_plan_count', true) = 'on' AND tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$p$, tbl, current_user);
  END LOOP;
END $$;--> statement-breakpoint
DO $$
DECLARE body text := pg_catalog.pg_get_functiondef('public.ministry_plan_count(uuid,text)'::regprocedure);
  social_anchor constant text := $a$AND platform NOT IN ('wordpress', 'shopify', 'wix', 'webflow');$a$;
  auto_anchor constant text := $a$SELECT count(*) INTO n FROM public.newsletter_automations WHERE tenant_id = p_tenant AND state = 'active';$a$;
BEGIN
  IF pg_catalog.length(body) - pg_catalog.length(pg_catalog.replace(body, social_anchor, '')) <> pg_catalog.length(social_anchor) THEN
    RAISE EXCEPTION 'ministry_plan_count socialAccounts anchor missing';
  END IF;
  IF pg_catalog.length(body) - pg_catalog.length(pg_catalog.replace(body, auto_anchor, '')) <> pg_catalog.length(auto_anchor) THEN
    RAISE EXCEPTION 'ministry_plan_count automations anchor missing';
  END IF;
  body := pg_catalog.replace(body, social_anchor, $social$;
    n := n
      + (SELECT count(DISTINCT (provider, external_account_ref)) FROM public.office_connections WHERE tenant_id = p_tenant AND platform IS NOT NULL)
      + (SELECT count(*) FROM public.ads_accounts WHERE tenant_id = p_tenant AND status = 'active');$social$);
  body := pg_catalog.replace(body, auto_anchor, auto_anchor || $meters$
  ELSIF p_meter = 'autoDmRuns' THEN
    SELECT count(*) INTO n FROM public.social_auto_dm_jobs WHERE tenant_id = p_tenant
      AND state IN ('sent', 'dispatching', 'unknown')
      AND coalesce(completed_at, first_attempt_at, created_at) >= date_trunc('month', now() AT TIME ZONE 'utc') AT TIME ZONE 'utc';
  ELSIF p_meter = 'managedAds' THEN
    SELECT count(*) INTO n FROM public.ads_campaigns WHERE tenant_id = p_tenant
      AND status NOT IN ('archived', 'deleted');$meters$);
  EXECUTE body;
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.ministry_auto_dm_plan_status(p_tenant uuid)
RETURNS TABLE(plan text, staff_override text, exempt boolean, used bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  prior text := coalesce(current_setting('app.ministry_plan_count', true), '');
  prior_tenant text := coalesce(current_setting('app.tenant_id', true), '');
  v_plan text := 'free';
  v_override text := NULL;
  v_exempt boolean := false;
  v_used bigint := 0;
BEGIN
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  PERFORM set_config('app.ministry_plan_count', 'on', true);
  SELECT coalesce(mp.plan, 'free'), mp.staff_override INTO v_plan, v_override
    FROM public.ministry_plans mp WHERE mp.tenant_id = p_tenant;
  v_plan := coalesce(v_plan, 'free');
  v_exempt := coalesce(public.ministry_plan_exempt(p_tenant), false);
  SELECT count(*) INTO v_used FROM public.social_auto_dm_jobs
    WHERE tenant_id = p_tenant AND state IN ('sent', 'dispatching', 'unknown')
      AND coalesce(completed_at, first_attempt_at, created_at) >= date_trunc('month', now() AT TIME ZONE 'utc') AT TIME ZONE 'utc';
  PERFORM set_config('app.ministry_plan_count', prior, true);
  PERFORM set_config('app.tenant_id', prior_tenant, true);
  RETURN QUERY SELECT v_plan, v_override, v_exempt, coalesce(v_used, 0);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.ministry_auto_dm_plan_status(uuid) FROM PUBLIC, harvest_app;--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname = 'harvest_worker') THEN
    GRANT EXECUTE ON FUNCTION public.ministry_auto_dm_plan_status(uuid) TO harvest_worker;
  END IF;
END $$;
