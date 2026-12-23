ALTER TABLE "ministry_profile_fields" DROP CONSTRAINT "ministry_profile_field_name";--> statement-breakpoint
ALTER TABLE "ministry_locations" ADD COLUMN "services" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "ministry_locations" ADD CONSTRAINT "ministry_location_services" CHECK (jsonb_typeof("ministry_locations"."services") = 'array' and jsonb_array_length("ministry_locations"."services") <= 20);--> statement-breakpoint
ALTER TABLE "ministry_profile_fields" ADD CONSTRAINT "ministry_profile_field_name" CHECK ("ministry_profile_fields"."field" in ('name','description','logo','cover','tradition','website','email','phone','socialLinks','serviceTimes','pastor'));
--> statement-breakpoint
-- The directory card and the church page give out the pastor's name and the services (day, time, name) with the same public-only rules as the
-- rest; the free service-time lines stay. The page also says whether there is a public cover, carries the church's time zone and the public pin
-- (for the directions link).
CREATE OR REPLACE FUNCTION public.church_directory_card(p_tenant uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('ministryId', e.tenant_id, 'name', n.value #>> '{}',
    'fields', coalesce((SELECT jsonb_object_agg(f.field, f.value) FROM public.ministry_profile_fields f
      WHERE f.tenant_id = e.tenant_id AND f.visibility = 'public'
        AND f.field IN ('description','tradition','website','email','phone','socialLinks','serviceTimes','pastor')), '{}'),
    'locations', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'name', l.name, 'city', l.city, 'region', l.region, 'country', l.country, 'serviceTimes', l.service_times, 'services', l.services,
      -- A pin waiting for its owner to check it after an address change is not given out.
      'latitude', CASE WHEN NOT l.pin_check THEN l.latitude END, 'longitude', CASE WHEN NOT l.pin_check THEN l.longitude END) ORDER BY l.is_primary DESC, l.name, l.id)
      FROM public.ministry_locations l WHERE l.tenant_id = e.tenant_id AND l.visibility = 'public'), '[]'))
  FROM public.church_directory_entries e
  JOIN public.ministry_profiles p ON p.tenant_id = e.tenant_id AND p.published
  JOIN public.ministry_profile_fields n ON n.tenant_id = e.tenant_id AND n.field = 'name' AND n.visibility = 'public'
  WHERE e.tenant_id = p_tenant AND e.opted_in AND e.verified_at IS NOT NULL
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.church_page(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior text := current_setting('app.tenant_id', true);
  listed boolean; home boolean; belongs boolean; published boolean; ministry text; result jsonb;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL THEN RETURN NULL; END IF;
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.church_directory_read', 'on', true);
  listed := public.church_directory_card(p_tenant) IS NOT NULL;
  PERFORM set_config('app.church_directory_read', '', true);
  PERFORM set_config('app.home_church', 'on', true);
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  home := EXISTS (SELECT FROM public.home_churches h WHERE h.user_id = actor AND h.tenant_id = p_tenant);
  -- On the team, or an active member of one of its communities.
  belongs := EXISTS (SELECT FROM public.workspaces w WHERE w.tenant_id = p_tenant AND w.audience = 'church')
    AND (EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor)
      OR EXISTS (SELECT FROM public.community_memberships c WHERE c.tenant_id = p_tenant AND c.user_id = actor AND c.status = 'active'));
  IF listed OR home OR belongs THEN
    SELECT p.published INTO published FROM public.ministry_profiles p WHERE p.tenant_id = p_tenant;
    published := coalesce(published, false);
    SELECT f.value #>> '{}' INTO ministry FROM public.ministry_profile_fields f WHERE f.tenant_id = p_tenant AND f.field = 'name' AND f.visibility = 'public';
    SELECT jsonb_build_object('ministryId', p_tenant, 'name', coalesce(ministry, w.name), 'listed', listed, 'home', home, 'belongs', belongs,
      'hasLogo', published AND EXISTS (SELECT FROM public.ministry_profile_fields f WHERE f.tenant_id = p_tenant AND f.field = 'logo' AND f.visibility = 'public'),
      -- Shift times are the church's own, whatever the visitor's device says.
      'timeZone', w.time_zone,
      'hasCover', published AND EXISTS (SELECT FROM public.ministry_profile_fields f WHERE f.tenant_id = p_tenant AND f.field = 'cover' AND f.visibility = 'public'),
      'fields', CASE WHEN published THEN coalesce((SELECT jsonb_object_agg(f.field, f.value) FROM public.ministry_profile_fields f
        WHERE f.tenant_id = p_tenant AND f.visibility = 'public' AND f.field IN ('description','tradition','website','email','phone','socialLinks','serviceTimes','pastor')), '{}') ELSE '{}' END,
      'locations', CASE WHEN published THEN coalesce((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'address1', l.address1, 'address2', l.address2,
        'city', l.city, 'region', l.region, 'postalCode', l.postal_code, 'country', l.country, 'serviceTimes', l.service_times, 'services', l.services,
        -- The pin goes into the directions link and is never written out; one waiting to be checked is not given.
        'latitude', CASE WHEN NOT l.pin_check THEN l.latitude END, 'longitude', CASE WHEN NOT l.pin_check THEN l.longitude END) ORDER BY l.is_primary DESC, l.name, l.id)
        FROM public.ministry_locations l WHERE l.tenant_id = p_tenant AND l.visibility = 'public'), '[]') ELSE '[]' END)
    INTO result FROM public.workspaces w WHERE w.tenant_id = p_tenant;
  END IF;
  PERFORM set_config('app.home_church', '', true);
  PERFORM set_config('app.tenant_id', coalesce(prior, ''), true);
  RETURN result;
END $$;
