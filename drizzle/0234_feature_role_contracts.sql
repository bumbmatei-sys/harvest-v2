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
