-- Wave 3 / Track C: count in-flight managed ad launch requests (launching / ambiguous,
-- not yet linked to a counted campaign) in the managedAds plan meter so concurrent
-- launches at limit - 1 cannot both pass checkCapacity.
DROP POLICY IF EXISTS ministry_plan_count_read ON public.ads_launch_requests;--> statement-breakpoint
DO $$
BEGIN
  EXECUTE format($p$CREATE POLICY ministry_plan_count_read ON public.ads_launch_requests FOR SELECT TO %I
    USING (current_setting('app.ministry_plan_count', true) = 'on' AND tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$p$, current_user);
END $$;--> statement-breakpoint
DO $$
DECLARE
  body text := pg_catalog.pg_get_functiondef('public.ministry_plan_count(uuid,text)'::regprocedure);
  anchor constant text := $a$SELECT count(*) INTO n FROM public.ads_campaigns WHERE tenant_id = p_tenant
      AND status NOT IN ('archived', 'deleted');$a$;
BEGIN
  IF pg_catalog.length(body) - pg_catalog.length(pg_catalog.replace(body, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'ministry_plan_count managedAds anchor missing';
  END IF;
  body := pg_catalog.replace(body, anchor, anchor || $inflight$
    n := n + (
      SELECT count(*) FROM public.ads_launch_requests r
      WHERE r.tenant_id = p_tenant
        AND r.status IN ('launching', 'ambiguous')
        AND (r.kind = 'campaign' OR (r.kind = 'boost' AND nullif(r.payload->>'existingAdSetId', '') IS NULL))
        AND (
          r.result_campaign_id IS NULL
          OR NOT EXISTS (
            SELECT 1 FROM public.ads_campaigns c
            WHERE c.tenant_id = r.tenant_id
              AND c.id = r.result_campaign_id
              AND c.status NOT IN ('archived', 'deleted')
          )
        )
    );$inflight$);
  EXECUTE body;
END $$;
