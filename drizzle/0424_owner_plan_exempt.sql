-- A ministry whose current owner is on Harvest's staff list as owner has no plan limits. Decided here from the two records themselves, never
-- from an address or from anything a request carries; it ends when the role is taken away or the ministry changes owner. Number provisional.
CREATE FUNCTION public.ministry_plan_exempt_of(p_tenant uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE staff text := coalesce(current_setting('app.platform_staff', true), ''); access text := coalesce(current_setting('app.access_tenant', true), ''); answer boolean;
BEGIN
  IF p_tenant IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.platform_staff', 'on', true);
  PERFORM set_config('app.access_tenant', p_tenant::text, true);
  SELECT EXISTS (SELECT FROM public.workspace_members w JOIN public.platform_staff s ON s.user_id = w.user_id
    WHERE w.tenant_id = p_tenant AND public.access_role(w.tenant_id, w.user_id, 'owner_admin', w.role_id) = 'owner' AND s.role = 'owner' AND s.revoked_at IS NULL) INTO answer;
  PERFORM set_config('app.platform_staff', staff, true);
  PERFORM set_config('app.access_tenant', access, true);
  RETURN answer;
END $$;--> statement-breakpoint
-- The server's question, for the ministry it has already verified and no other.
CREATE FUNCTION public.ministry_plan_exempt(p_tenant uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_tenant = nullif(current_setting('app.tenant_id', true), '')::uuid AND public.ministry_plan_exempt_of(p_tenant)
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.ministry_plan_exempt_of(uuid), public.ministry_plan_exempt(uuid) FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.ministry_plan_exempt(uuid) TO harvest_app;--> statement-breakpoint
-- The database's own counting of public ways in (0404) agrees with the server.
DO $$
DECLARE signature text; body text; patched text; found integer := 0;
  plain constant text := $re$EXISTS \(SELECT FROM public\.ministry_plans p WHERE p\.tenant_id = (\w+) AND \(p\.plan <> 'free' OR p\.staff_override = 'all_features'\)\)$re$;
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.ministry_intake_settle(uuid)', 'public.ministry_intake_recount(uuid,boolean)',
    'public.ministry_intake_closed(text,text,timestamptz)', 'public.ministry_community_full(text,integer)'] LOOP
    body := pg_get_functiondef(signature::regprocedure);
    patched := regexp_replace(body, plain, $new$(public.ministry_plan_exempt_of(\1) OR EXISTS (SELECT FROM public.ministry_plans p WHERE p.tenant_id = \1 AND (p.plan <> 'free' OR p.staff_override = 'all_features')))$new$, 'g');
    IF patched = body THEN RAISE EXCEPTION 'owner exemption: unexpected body of %', signature; END IF;
    EXECUTE patched;
  END LOOP;
END $$;--> statement-breakpoint
-- The storage safety limits leave these ministries alone too. Limits against misuse stay for everyone.
DO $$
DECLARE body text := pg_get_functiondef('public.storage_guard()'::regprocedure);
  daily constant text := 'IF today >= cap.person_files_per_day THEN';
  total constant text := 'IF used + incoming > cap.ministry_bytes AND NOT replaces THEN';
BEGIN
  IF strpos(body, daily) = 0 OR strpos(body, total) = 0 THEN RAISE EXCEPTION 'owner exemption: unexpected body of storage_guard'; END IF;
  body := replace(body, daily, 'IF today >= cap.person_files_per_day AND NOT public.ministry_plan_exempt_of(NEW.tenant_id) THEN');
  EXECUTE replace(body, total, 'IF used + incoming > cap.ministry_bytes AND NOT replaces AND NOT public.ministry_plan_exempt_of(NEW.tenant_id) THEN');
END $$;
