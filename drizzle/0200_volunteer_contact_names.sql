-- Volunteers managers can read the names of CRM people already in this roster.
-- CRM table policies stay in force for application queries, including for managers.
CREATE FUNCTION public.volunteer_contact_names(p_tenant uuid)
RETURNS TABLE(volunteer_id uuid, display_name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF p_tenant IS NULL OR p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid
    OR coalesce(public.volunteer_role(p_tenant), '') NOT IN ('owner', 'admin') THEN
    RETURN;
  END IF;

  INSERT INTO public.volunteer_roster_grants VALUES (pg_backend_pid(), pg_current_xact_id()::text, p_tenant);
  RETURN QUERY
    SELECT v.id, c.name FROM public.volunteers v
    JOIN public.contacts c ON c.tenant_id = v.tenant_id AND c.id = v.contact_id
    WHERE v.tenant_id = p_tenant AND c.erased_at IS NULL;
  DELETE FROM public.volunteer_roster_grants WHERE backend = pg_backend_pid();
END $$;
REVOKE ALL ON FUNCTION public.volunteer_contact_names(uuid) FROM PUBLIC, harvest_app;
GRANT EXECUTE ON FUNCTION public.volunteer_contact_names(uuid) TO harvest_app;
