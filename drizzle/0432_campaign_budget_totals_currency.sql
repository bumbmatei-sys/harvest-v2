-- Resolve campaign budget totals currency from campaign_drafts, then existing campaign_budget_lines, then 'USD'.
-- Uses pg_get_functiondef with a strict single-anchor check so the signature, search_path, and grants stay intact.
DO $$
DECLARE
  definition text := pg_catalog.pg_get_functiondef('public.campaign_budget_totals_scoped(uuid,uuid)'::regprocedure);
  anchor text := $a$SELECT coalesce((SELECT budget->>'currency' FROM public.campaign_drafts WHERE tenant_id=p_tenant AND campaign_id=p_campaign),'USD') INTO unit;$a$;
  wanted text := $b$SELECT coalesce((SELECT budget->>'currency' FROM public.campaign_drafts WHERE tenant_id=p_tenant AND campaign_id=p_campaign),(SELECT l.currency FROM public.campaign_budget_lines l WHERE l.tenant_id = p_tenant AND l.campaign_id = p_campaign LIMIT 1),'USD') INTO unit;$b$;
BEGIN
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'campaign_budget_totals currency: unexpected body of public.campaign_budget_totals_scoped';
  END IF;
  EXECUTE pg_catalog.replace(definition, anchor, wanted);
END $$;
