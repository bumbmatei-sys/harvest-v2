-- Who on a service's team may see and open a shared part's file. The functions read files as their owner, only inside the roster's transaction grant.
DO $$ BEGIN
  EXECUTE format('CREATE POLICY serving_file_reader ON public.files FOR SELECT TO %I USING (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid
    AND EXISTS (SELECT FROM public.volunteer_roster_grants g WHERE g.backend = pg_backend_pid() AND g.transaction = pg_current_xact_id_if_assigned()::text))', current_user);
END $$;--> statement-breakpoint
-- The person's view of a service names each shared part's file (never its address).
DO $$
DECLARE definition text; patched text;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.service_for_volunteer_open(uuid,uuid)'::regprocedure);
  patched := pg_catalog.replace(definition, $a$, false)) ORDER BY p.position)$a$, $b$, false),
            'file', (SELECT jsonb_build_object('name', f.name, 'mime', f.mime, 'position', p.position) FROM public.files f
              WHERE f.tenant_id = p_tenant AND f.id = p.file_id AND f.status = 'ready' AND NOT f.social_upload)) ORDER BY p.position)$b$);
  IF definition = patched THEN RAISE EXCEPTION 'service files: unexpected service_for_volunteer'; END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
-- The stored file of one shared part, for someone the service's own view answers: the same rule, asked through it.
CREATE FUNCTION public.service_file(p_tenant uuid, p_service uuid, p_position integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); previous text := current_setting('app.tenant_id', true); result jsonb;
BEGIN
  IF actor IS NULL OR public.service_for_volunteer(p_tenant, p_service) IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.user_id', actor, true);
  PERFORM public.serving_enter(p_tenant, false);
  SELECT jsonb_build_object('key', f.key, 'mime', f.mime, 'size', f.size) INTO result
    FROM public.service_shared_parts p JOIN public.files f ON f.tenant_id = p.tenant_id AND f.id = p.file_id
    WHERE p.tenant_id = p_tenant AND p.service_id = p_service AND p.position = p_position AND f.status = 'ready' AND NOT f.social_upload;
  PERFORM public.serving_exit(previous);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.service_file(uuid, uuid, integer) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.service_file(uuid, uuid, integer) TO harvest_app;
