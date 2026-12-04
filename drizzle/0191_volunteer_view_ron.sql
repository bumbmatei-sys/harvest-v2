ALTER TABLE "catalog_landings" DROP CONSTRAINT "catalog_landing_price";--> statement-breakpoint
ALTER TABLE "catalog_landings" ADD CONSTRAINT "catalog_landing_price" CHECK (("catalog_landings"."price_cents" is null and "catalog_landings"."currency" is null and "catalog_landings"."sale_cents" is null)
    or ("catalog_landings"."price_cents" between 100 and 10000000 and "catalog_landings"."currency" in ('USD','EUR','GBP','RON')));--> statement-breakpoint
-- RON on landing prices (founder, 4 Dec): the landing price joins fundraising and campaign budgets, which already allow it.
-- Volunteers at view (4 Dec follow-up): a collaborator whose Volunteers grant is view reads the ministry's active roles and shifts and their fill counts,
-- as a member does, and changes nothing (no sign-up, no availability, no staff action). A plain viewer role keeps the original rule (no roster).
-- Only access_role decides: a collaborator with Volunteers at view reads as `viewer` for volunteers and as `guest` for owner_admin (no area grants it),
-- while a plain viewer role reads as `viewer` for both. The caller's own membership row is read as volunteer_role reads it.
CREATE FUNCTION public.volunteer_reader(p_tenant uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM public.workspace_members m
    WHERE m.tenant_id = p_tenant AND m.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
      AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND (public.access_role(m.tenant_id, m.user_id, 'volunteers', m.role_id) = 'member'
        OR (public.access_role(m.tenant_id, m.user_id, 'volunteers', m.role_id) = 'viewer' AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) = 'guest')))
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.volunteer_reader(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.volunteer_reader(uuid) TO harvest_app;--> statement-breakpoint
ALTER POLICY volunteer_roles_read ON public.volunteer_roles USING (public.volunteer_reader(tenant_id) AND NOT archived);--> statement-breakpoint
ALTER POLICY volunteer_slots_read ON public.volunteer_slots USING (public.volunteer_reader(tenant_id) AND public.volunteer_slot_active(volunteer_slots));--> statement-breakpoint
DO $$
DECLARE def text; updated text;
  needle constant text := $old$IF role IS NULL OR role NOT IN ('owner','admin','member') THEN$old$;
  replacement constant text := $new$IF role IS NULL OR (role NOT IN ('owner','admin','member') AND NOT (p_action = 'counts' AND role = 'viewer' AND EXISTS (
    SELECT FROM public.workspace_members v WHERE v.tenant_id = p_tenant AND v.user_id = actor
      AND public.access_role(v.tenant_id, v.user_id, 'owner_admin', v.role_id) = 'guest'))) THEN$new$;
BEGIN
  def := pg_get_functiondef('public.volunteer_change(uuid,text,uuid,text,uuid,timestamptz)'::regprocedure);
  updated := replace(def, needle, replacement);
  IF length(updated) - length(def) <> length(replacement) - length(needle) THEN
    RAISE EXCEPTION 'Expected one role check in volunteer_change';
  END IF;
  EXECUTE updated;
END $$;
