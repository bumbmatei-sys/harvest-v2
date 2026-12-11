-- Campaigns manage carries the same discard permission as a ministry admin.
-- The draft policy already resolves feature access. Keep the trigger in step with it.
CREATE OR REPLACE FUNCTION public.campaign_drafts_guard_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.id IS DISTINCT FROM OLD.id
    OR NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.client_key IS DISTINCT FROM OLD.client_key THEN
    RAISE EXCEPTION 'a draft keeps its ministry, creator and key' USING ERRCODE = '42501';
  END IF;
  IF NEW.status = 'discarded' AND OLD.status = 'draft' AND OLD.created_by IS DISTINCT FROM actor
    AND NOT EXISTS (
      SELECT 1 FROM public.workspace_members m
      WHERE m.tenant_id = OLD.tenant_id AND m.user_id = actor
        AND public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) IN ('owner', 'admin')
    ) THEN
    RAISE EXCEPTION 'only the creator, an owner or an admin can discard a draft' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
-- Catalog changes refresh their Discover projection in the same transaction. Catalog
-- managers need their own course and product control rows for that refresh.
-- The opt-in and platform-review triggers still enforce their separate permissions.
CREATE POLICY discover_controls_catalog ON public.discover_controls TO harvest_app
  USING (resource_type IN ('course', 'product') AND public.catalog_staff(tenant_id))
  WITH CHECK (resource_type IN ('course', 'product') AND public.catalog_staff(tenant_id));
--> statement-breakpoint
-- Check-in shares events_is_manager with the roster (0219), which resolves a collaborator's Communities grant through access_role.
-- access_role reads app.tenant_id, which the scope reset clears, so set it again for a verified member of the requested ministry only.
CREATE OR REPLACE FUNCTION public.event_checkin_operate(p_tenant uuid, p_event uuid, p_action text, p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor text := nullif(current_setting('app.user_id', true), '');
  prior jsonb;
  outcome jsonb;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR p_event IS NULL OR p_action IS NULL
    OR p_action NOT IN ('list', 'apply', 'pass') THEN RETURN '{"outcome":"not_found"}'; END IF;
  prior := public.blog_scope_clear();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.tenant_id', coalesce((SELECT w.tenant_id::text FROM public.workspace_members w
    WHERE w.tenant_id = p_tenant AND w.user_id = actor), ''), true);
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
  PERFORM set_config('app.checkin_event', p_event::text, true);
  outcome := public.event_checkin_perform(p_tenant, p_event, actor, p_action, p_input);
  PERFORM public.blog_scope_restore(prior);
  RETURN outcome;
END $$;
