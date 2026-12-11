DO $$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.notification_area_lookup') || ',';
  addition constant text := quote_literal('app.campaign_list_progress') || ',';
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
-- The list may disclose progress to readers. Checklist rows and draft assignments keep their existing permissions.
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['campaigns', 'campaign_checklist_items', 'campaign_drafts', 'campaign_draft_assignments', 'workspace_members'] LOOP
    EXECUTE format($policy$CREATE POLICY campaign_list_progress_read ON public.%I FOR SELECT TO %I
      USING (tenant_id = nullif(current_setting('app.campaign_list_progress', true), '')::uuid
        AND tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid%s)$policy$,
      tbl, current_user, CASE WHEN tbl = 'workspace_members' THEN ' AND user_id = nullif(current_setting(''app.user_id'', true), '''')' ELSE '' END);
  END LOOP;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.campaign_list_progress(p_tenant uuid, p_campaigns uuid[], p_events boolean)
RETURNS TABLE (id uuid, done integer)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
  stored_role text; manage_events boolean;
  prior_campaign_list_progress text := coalesce(current_setting('app.campaign_list_progress', true), '');
  prior_campaign_budget_tenant text := coalesce(current_setting('app.campaign_budget_tenant', true), '');
  prior_events_tenant text := coalesce(current_setting('app.events_tenant', true), '');
  prior_community_definer_tenant text := coalesce(current_setting('app.community_definer_tenant', true), '');
BEGIN
  -- Rejected arguments leave the caller's scope untouched.
  IF actor IS NULL OR p_tenant IS NULL OR coalesce(cardinality(p_campaigns), 0) NOT BETWEEN 1 AND 100
    OR p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid THEN RETURN; END IF;
  PERFORM set_config('app.campaign_list_progress', p_tenant::text, true);
  SELECT m.role_id INTO stored_role FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor;
  IF stored_role IS NULL OR coalesce(public.access_role(p_tenant, actor, 'campaigns', stored_role), '') NOT IN ('owner', 'admin', 'member', 'viewer') THEN
    PERFORM set_config('app.campaign_list_progress', prior_campaign_list_progress, true);
    RETURN;
  END IF;
  manage_events := public.access_role(p_tenant, actor, 'communities', stored_role) IN ('owner', 'admin');
  PERFORM set_config('app.campaign_budget_tenant', p_tenant::text, true);
  IF p_events THEN
    PERFORM set_config('app.events_tenant', p_tenant::text, true);
    PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
  ELSE
    PERFORM set_config('app.events_tenant', '', true);
    PERFORM set_config('app.community_definer_tenant', '', true);
  END IF;

  -- Mirror the automatic checklist items. Event evidence uses the same visibility predicate as the campaign events list.
  RETURN QUERY
    SELECT c.id, (SELECT count(*)::integer FROM (
      SELECT i.item FROM public.campaign_checklist_items i
        WHERE i.tenant_id = p_tenant AND i.campaign_id = c.id AND i.done
      UNION SELECT 'assign_leaders' WHERE cardinality(d.departments) > 0 AND d.departments <@ leaders.departments
      UNION SELECT 'assign_counseling' WHERE 'counseling' = ANY(d.departments) AND 'counseling' = ANY(leaders.departments)
      UNION SELECT 'define_budget' WHERE EXISTS (
        SELECT FROM public.campaign_budget_lines b WHERE b.tenant_id = p_tenant AND b.campaign_id = c.id)
      UNION SELECT 'create_events' WHERE p_events AND EXISTS (
        SELECT FROM public.campaign_event_links l JOIN public.events e ON e.tenant_id = l.tenant_id AND e.id = l.event_id
        WHERE l.tenant_id = p_tenant AND l.campaign_id = c.id
          AND (manage_events OR (e.published_at IS NOT NULL AND e.status = 'published'
            AND public.events_sources(p_tenant, e.id, actor, statement_timestamp()) <> '{}'::jsonb)))
    ) completed)
    FROM public.campaigns c
    LEFT JOIN public.campaign_drafts d ON d.tenant_id = c.tenant_id AND d.campaign_id = c.id
    LEFT JOIN LATERAL (
      SELECT array_agg(a.department) AS departments FROM public.campaign_draft_assignments a
      WHERE a.tenant_id = p_tenant AND a.draft_id = d.id AND a.role = 'leader'
    ) leaders ON true
    WHERE c.tenant_id = p_tenant AND c.id = ANY(p_campaigns) AND c.archived_at IS NULL;
  PERFORM set_config('app.campaign_list_progress', prior_campaign_list_progress, true);
  PERFORM set_config('app.campaign_budget_tenant', prior_campaign_budget_tenant, true);
  PERFORM set_config('app.events_tenant', prior_events_tenant, true);
  PERFORM set_config('app.community_definer_tenant', prior_community_definer_tenant, true);
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.campaign_list_progress', prior_campaign_list_progress, true);
  PERFORM set_config('app.campaign_budget_tenant', prior_campaign_budget_tenant, true);
  PERFORM set_config('app.events_tenant', prior_events_tenant, true);
  PERFORM set_config('app.community_definer_tenant', prior_community_definer_tenant, true);
  RAISE;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.campaign_list_progress(uuid, uuid[], boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.campaign_list_progress(uuid, uuid[], boolean) TO harvest_app;
