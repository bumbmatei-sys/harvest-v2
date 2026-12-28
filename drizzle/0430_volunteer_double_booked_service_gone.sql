-- Ignore shifts whose linked service has been archived when warning about double-booking in public.volunteer_change.
-- Uses pg_get_functiondef with a strict single-anchor check so the signature, SECURITY DEFINER, search_path, and grants stay intact.
DO $$
DECLARE
  definition text := pg_catalog.pg_get_functiondef('public.volunteer_change(uuid,text,uuid,text,uuid,timestamptz)'::regprocedure);
  anchor text := $a$AND s.starts_at < slot.ends_at AND s.ends_at > slot.starts_at AND s.cancelled_at IS NULL) THEN$a$;
  wanted text := $b$AND s.starts_at < slot.ends_at AND s.ends_at > slot.starts_at AND s.cancelled_at IS NULL AND (s.service_id IS NULL OR NOT public.service_gone(s.tenant_id, s.service_id))) THEN$b$;
BEGIN
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'volunteer double_booked service_gone: unexpected body of public.volunteer_change';
  END IF;
  EXECUTE pg_catalog.replace(definition, anchor, wanted);
END $$;
