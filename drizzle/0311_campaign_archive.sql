-- Archive and restore a project (campaign). Owners and admins may set and clear archived_at; nothing is deleted and no gift, budget line,
-- task or person is touched. Status stays as it was, and cannot change while the project is archived.
GRANT UPDATE (archived_at) ON public.campaigns TO harvest_app;
--> statement-breakpoint
CREATE POLICY campaigns_set_archived ON public.campaigns FOR UPDATE TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = campaigns.tenant_id
      AND m.user_id = nullif(current_setting('app.user_id', true), '') AND public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) IN ('owner', 'admin')))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND status IN ('draft', 'active')
    AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = campaigns.tenant_id
      AND m.user_id = nullif(current_setting('app.user_id', true), '') AND public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) IN ('owner', 'admin')));
--> statement-breakpoint
-- Policies are OR'd, so the freeze on an archived project's status is a trigger.
CREATE FUNCTION public.campaigns_guard_archived_status() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF OLD.archived_at IS NOT NULL AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'an archived campaign keeps its status' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER campaigns_guard_archived_status BEFORE UPDATE ON public.campaigns FOR EACH ROW EXECUTE FUNCTION public.campaigns_guard_archived_status();
--> statement-breakpoint
-- The project list counts setup progress for archived projects too: the Completed list shows them.
CREATE OR REPLACE FUNCTION public.campaign_list_progress(p_tenant uuid, p_campaigns uuid[], p_events boolean)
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
        WHERE i.tenant_id = p_tenant AND i.campaign_id = c.id AND i.done AND i.item <> 'assign_leaders'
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
      SELECT array_agg(a.department) AS departments FROM public.campaign_team(p_tenant,c.id) a WHERE a.leader
    ) leaders ON true
    WHERE c.tenant_id = p_tenant AND c.id = ANY(p_campaigns);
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
