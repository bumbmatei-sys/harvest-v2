-- Founder decision (1 Dec 2026): Harvest admins verify church directory listings, after checking them.
-- Only an active Harvest staff admin (platform_staff role 'admin') can verify or unverify. The ministry's own owners and admins
-- can't verify themselves. Staff see only public listing data (the published public name and public locations) and every
-- staff read and change writes a platform_staff_audit row.
DO $$
DECLARE item record; original text; patched text; anchor text := '''app.community_stats_write''';
  replacement text := anchor || ',''app.church_directory_staff''';
BEGIN
  FOR item IN SELECT unnest(ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()']) AS signature LOOP
    original := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(original, anchor, replacement);
    IF pg_catalog.length(patched) - pg_catalog.length(original) <> pg_catalog.length(replacement) - pg_catalog.length(anchor) THEN
      RAISE EXCEPTION 'Expected one reset insertion point in %', item.signature;
    END IF;
    EXECUTE patched;
  END LOOP;
  -- Read and update only: the staff definers never insert or delete listing rows.
  EXECUTE format($p$CREATE POLICY church_directory_staff_read ON public.church_directory_entries FOR SELECT TO %I
    USING (current_setting('app.church_directory_staff', true) = 'on')$p$, current_user);
  EXECUTE format($p$CREATE POLICY church_directory_staff_update ON public.church_directory_entries FOR UPDATE TO %I
    USING (current_setting('app.church_directory_staff', true) = 'on')
    WITH CHECK (current_setting('app.church_directory_staff', true) = 'on')$p$, current_user);
END $$;
--> statement-breakpoint
-- The staff queue: opted-in listings that are waiting ('pending') or already verified ('verified'), with public data only.
CREATE FUNCTION public.platform_church_directory_queue(p_state text, p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF public.platform_staff_role(actor) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  IF p_state IS NULL OR p_state NOT IN ('pending', 'verified') THEN RAISE EXCEPTION 'invalid state' USING ERRCODE = '22023'; END IF;
  PERFORM set_config('app.church_directory_staff', 'on', true);
  PERFORM set_config('app.church_directory_read', 'on', true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('ministryId', q.tenant_id, 'name', q.name, 'verifiedAt', q.verified_at,
    'locations', coalesce((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'city', l.city, 'region', l.region, 'country', l.country)
      ORDER BY l.is_primary DESC, l.name, l.id) FROM public.ministry_locations l WHERE l.tenant_id = q.tenant_id AND l.visibility = 'public'), '[]'))
    ORDER BY q.tenant_id), '[]')
  INTO result FROM (
    SELECT e.tenant_id, e.verified_at, n.value #>> '{}' AS name
    FROM public.church_directory_entries e
    JOIN public.ministry_profiles p ON p.tenant_id = e.tenant_id AND p.published
    JOIN public.ministry_profile_fields n ON n.tenant_id = e.tenant_id AND n.field = 'name' AND n.visibility = 'public'
    WHERE e.opted_in AND (e.verified_at IS NOT NULL) = (p_state = 'verified')
    ORDER BY e.tenant_id LIMIT greatest(1, least(coalesce(p_limit, 50), 100))
  ) q;
  PERFORM set_config('app.church_directory_staff', '', true);
  PERFORM set_config('app.church_directory_read', '', true);
  PERFORM public.platform_staff_log(actor, 'church_directory.queue', 'queue', p_state, NULL);
  RETURN result;
END $$;
--> statement-breakpoint
-- Verify or unverify one listing. Verifying again keeps the first verification time. Returns false for a ministry with no listing.
CREATE FUNCTION public.platform_church_directory_verify(p_tenant uuid, p_verified boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); changed integer;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF public.platform_staff_role(actor) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  IF p_tenant IS NULL OR p_verified IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.church_directory_staff', 'on', true);
  UPDATE public.church_directory_entries SET verified_at = CASE WHEN p_verified THEN coalesce(verified_at, now()) END
    WHERE tenant_id = p_tenant;
  GET DIAGNOSTICS changed = ROW_COUNT;
  PERFORM set_config('app.church_directory_staff', '', true);
  IF changed = 0 THEN RETURN false; END IF;
  PERFORM public.platform_staff_log(actor, CASE WHEN p_verified THEN 'church_directory.verify' ELSE 'church_directory.unverify' END,
    'ministry', p_tenant::text, p_tenant);
  RETURN true;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_church_directory_queue(text,integer), public.platform_church_directory_verify(uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.platform_church_directory_queue(text,integer), public.platform_church_directory_verify(uuid,boolean) TO harvest_app;
