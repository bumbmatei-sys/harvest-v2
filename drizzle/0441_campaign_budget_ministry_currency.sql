-- A project with no draft and no budget line is totalled in the ministry's main currency, as the app labels it (it was totalled in USD, so a
-- euro expense counted as nothing). Order: the draft's, then a recorded budget line's, then the ministry's first supported currency by what it
-- has raised, then USD. Where the project already has spending and none of it is in that one, the currency of the earliest expense is kept, so
-- a later change in what the ministry mostly raises does not turn recorded spending into nothing. Nothing stored is changed. The totals say which currency they are in, for readers who cannot see the giving records.
-- The four giving tables open to the owner under the flag campaign_budget_totals already sets and clears for this one ministry.
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['giving_ledger_entries','fundraising_campaigns','fundraising_pledges','giving_recurrences'] LOOP
    EXECUTE format($p$CREATE POLICY budget_currency ON public.%I FOR SELECT TO %I
      USING (tenant_id = nullif(current_setting('app.campaign_budget_tenant', true), '')::uuid
         AND tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$p$, tbl, current_user);
  END LOOP;
END $$;
--> statement-breakpoint
DO $$
DECLARE
  definition text := pg_catalog.pg_get_functiondef('public.campaign_budget_totals_scoped(uuid,uuid)'::regprocedure);
  anchor text := $a$SELECT coalesce((SELECT budget->>'currency' FROM public.campaign_drafts WHERE tenant_id=p_tenant AND campaign_id=p_campaign),(SELECT l.currency FROM public.campaign_budget_lines l WHERE l.tenant_id = p_tenant AND l.campaign_id = p_campaign LIMIT 1),'USD') INTO unit;$a$;
  -- The same list and order as currencyOrder() and fundraisingCurrencies in the app.
  wanted text := $b$SELECT coalesce((SELECT budget->>'currency' FROM public.campaign_drafts WHERE tenant_id=p_tenant AND campaign_id=p_campaign),(SELECT l.currency FROM public.campaign_budget_lines l WHERE l.tenant_id = p_tenant AND l.campaign_id = p_campaign LIMIT 1)) INTO unit;
  IF unit IS NULL THEN
    SELECT used.currency INTO unit FROM (
        SELECT g.currency, 1 AS gift FROM public.giving_ledger_entries g WHERE g.tenant_id = p_tenant AND g.kind = 'gift'
        UNION ALL SELECT f.currency, 0 FROM public.fundraising_campaigns f WHERE f.tenant_id = p_tenant
        UNION ALL SELECT p.currency, 0 FROM public.fundraising_pledges p WHERE p.tenant_id = p_tenant
        UNION ALL SELECT r.currency, 0 FROM public.giving_recurrences r WHERE r.tenant_id = p_tenant
      ) used WHERE used.currency IN ('USD','EUR','GBP','CAD','AUD','NZD','CHF','ZAR','BRL','MXN','INR','PHP','KES','NGN','GHS','RON')
      GROUP BY used.currency ORDER BY pg_catalog.sum(used.gift) DESC, pg_catalog.count(*) DESC, used.currency LIMIT 1;
    unit := coalesce(unit, 'USD');
    SELECT coalesce((SELECT e.currency FROM public.ministry_expenses e WHERE e.tenant_id = p_tenant AND e.campaign_id = p_campaign AND e.voided_at IS NULL
      ORDER BY (e.currency = unit) DESC, e.created_at, e.id LIMIT 1), unit) INTO unit;
  END IF;$b$;
  named text := $c$jsonb_build_object('outcome', 'ok',$c$;
BEGIN
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor)
    OR pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, named, '')) <> pg_catalog.length(named) THEN
    RAISE EXCEPTION 'campaign_budget_totals ministry currency: unexpected body of public.campaign_budget_totals_scoped';
  END IF;
  EXECUTE pg_catalog.replace(pg_catalog.replace(definition, anchor, wanted), named, named || $d$ 'currency', unit,$d$);
END $$;
