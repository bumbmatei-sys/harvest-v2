ALTER TABLE "ministry_profile_fields" DROP CONSTRAINT "ministry_profile_field_name";--> statement-breakpoint
ALTER TABLE "ministry_profile_fields" ADD CONSTRAINT "ministry_profile_field_name" CHECK ("ministry_profile_fields"."field" in ('name','description','logo','cover','tradition','website','email','phone','socialLinks','serviceTimes','pastor','languages','accessibility'));
--> statement-breakpoint
-- U06. A church's languages and what it offers for access are public facts like the others: the directory card and the church page give them out.
DO $$
DECLARE item regprocedure; original text;
BEGIN
  FOREACH item IN ARRAY ARRAY['public.church_directory_card(uuid)'::regprocedure, (SELECT oid::regprocedure FROM pg_catalog.pg_proc WHERE proname = 'church_page' AND pronamespace = 'public'::regnamespace)] LOOP
    original := pg_catalog.pg_get_functiondef(item);
    IF strpos(original, '''serviceTimes'',''pastor'')') = 0 THEN RAISE EXCEPTION 'missing church fields anchor'; END IF;
    EXECUTE pg_catalog.replace(original, '''serviceTimes'',''pastor'')', '''serviceTimes'',''pastor'',''languages'',''accessibility'')');
  END LOOP;
END $$;
--> statement-breakpoint
-- The map and the nearby list also narrow by language and by what is offered for access.
DROP FUNCTION public.church_directory_nearby(double precision,double precision,double precision,double precision,double precision,double precision,double precision,text,double precision,uuid,text,integer);
CREATE FUNCTION public.church_directory_nearby(p_lat double precision, p_lng double precision, p_radius_km double precision, p_west double precision, p_south double precision, p_east double precision, p_north double precision, p_name text, p_after_km double precision, p_after uuid, p_denomination text DEFAULT NULL::text, p_day integer DEFAULT NULL::integer, p_language text DEFAULT NULL::text, p_access jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE result jsonb;
  earth constant double precision := 6371.0088;
  south double precision := p_south; north double precision := p_north; west double precision := p_west; east double precision := p_east;
  angle double precision; spread double precision;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF p_lat IS NULL OR p_lng IS NULL OR NOT (p_lat BETWEEN -90 AND 90) OR NOT (p_lng BETWEEN -180 AND 180) OR length(p_name) > 120 THEN
    RETURN '[]'::jsonb;
  END IF;
  IF p_radius_km IS NOT NULL THEN
    -- The box that holds the circle: every longitude when it reaches a pole, wrapped across the date line otherwise.
    angle := least(greatest(p_radius_km, 0) / earth, pi());
    south := greatest(p_lat - degrees(angle), -90);
    north := least(p_lat + degrees(angle), 90);
    west := -180; east := 180;
    IF angle < pi() / 2 AND p_lat - degrees(angle) > -90 AND p_lat + degrees(angle) < 90 THEN
      spread := degrees(asin(least(1, sin(angle) / cos(radians(p_lat)))));
      west := p_lng - spread; east := p_lng + spread;
      IF west < -180 THEN west := west + 360; END IF;
      IF east > 180 THEN east := east - 360; END IF;
    END IF;
  END IF;
  IF south IS NULL OR north IS NULL OR west IS NULL OR east IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.church_directory_read', 'on', true);
  WITH venues AS (
    SELECT l.tenant_id, 2 * earth * asin(least(1, sqrt(
        power(sin(radians(l.latitude - p_lat) / 2), 2) +
        cos(radians(p_lat)) * cos(radians(l.latitude)) * power(sin(radians(l.longitude - p_lng) / 2), 2)))) AS km
    FROM public.ministry_locations l
    WHERE l.visibility = 'public' AND NOT l.pin_check AND l.latitude IS NOT NULL AND l.latitude BETWEEN south AND north
      AND CASE WHEN west <= east THEN l.longitude BETWEEN west AND east ELSE l.longitude >= west OR l.longitude <= east END
  ), nearest AS (
    SELECT v.tenant_id, min(v.km) AS km FROM venues v
    WHERE p_radius_km IS NULL OR v.km <= p_radius_km
    GROUP BY v.tenant_id
  ), matches AS (
    SELECT t.tenant_id, t.km FROM nearest t
    JOIN public.church_directory_entries e ON e.tenant_id = t.tenant_id AND e.opted_in AND e.verified_at > now() - interval '12 months 30 days'
    JOIN public.ministry_profiles p ON p.tenant_id = t.tenant_id AND p.published
    JOIN public.ministry_profile_fields n ON n.tenant_id = t.tenant_id AND n.field = 'name' AND n.visibility = 'public'
    WHERE (p_after IS NULL OR (t.km, t.tenant_id) > (p_after_km, p_after))
      AND (p_name IS NULL OR strpos(lower(n.value #>> '{}'), lower(p_name)) > 0)
      AND (p_denomination IS NULL OR EXISTS (SELECT FROM public.ministry_profile_fields d
        WHERE d.tenant_id = t.tenant_id AND d.field = 'tradition' AND d.visibility = 'public' AND d.value #>> '{}' = p_denomination))
      AND (p_day IS NULL OR EXISTS (SELECT FROM public.ministry_locations s
        WHERE s.tenant_id = t.tenant_id AND s.visibility = 'public' AND s.services @> jsonb_build_array(jsonb_build_object('day', p_day))))
      AND (p_language IS NULL OR EXISTS (SELECT FROM public.ministry_profile_fields g
        WHERE g.tenant_id = t.tenant_id AND g.field = 'languages' AND g.visibility = 'public' AND g.value @> to_jsonb(p_language)))
      -- Every chosen thing must be offered.
      AND (p_access IS NULL OR EXISTS (SELECT FROM public.ministry_profile_fields a
        WHERE a.tenant_id = t.tenant_id AND a.field = 'accessibility' AND a.visibility = 'public' AND a.value @> p_access))
    ORDER BY t.km, t.tenant_id LIMIT 21
  )
  SELECT coalesce(jsonb_agg(public.church_directory_card(m.tenant_id) || jsonb_build_object('km', m.km) ORDER BY m.km, m.tenant_id), '[]')
  INTO result FROM matches m;
  PERFORM set_config('app.church_directory_read', '', true);
  RETURN result;
END $function$;
REVOKE ALL ON FUNCTION public.church_directory_nearby(double precision,double precision,double precision,double precision,double precision,double precision,double precision,text,double precision,uuid,text,integer,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.church_directory_nearby(double precision,double precision,double precision,double precision,double precision,double precision,double precision,text,double precision,uuid,text,integer,text,jsonb) TO harvest_app;
--> statement-breakpoint
-- The map and the nearby list also narrow by language and by what is offered for access.
DROP FUNCTION public.church_directory_map(double precision,double precision,double precision,double precision,text,text,integer);
CREATE FUNCTION public.church_directory_map(p_west double precision, p_south double precision, p_east double precision, p_north double precision, p_name text, p_denomination text DEFAULT NULL::text, p_day integer DEFAULT NULL::integer, p_language text DEFAULT NULL::text, p_access jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE result jsonb; cell double precision;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF p_west IS NULL OR p_south IS NULL OR p_east IS NULL OR p_north IS NULL OR p_south > p_north OR length(p_name) > 120 THEN
    RETURN '{"points":[],"clusters":[]}'::jsonb;
  END IF;
  cell := greatest((CASE WHEN p_west <= p_east THEN p_east - p_west ELSE p_east - p_west + 360 END) / 8, (p_north - p_south) / 12, 0.0001);
  PERFORM set_config('app.church_directory_read', 'on', true);
  WITH venues AS MATERIALIZED (
    SELECT l.tenant_id, l.id, l.latitude, l.longitude, l.name AS venue, n.value #>> '{}' AS name
    FROM public.ministry_locations l
    JOIN public.church_directory_entries e ON e.tenant_id = l.tenant_id AND e.opted_in AND e.verified_at > now() - interval '12 months 30 days'
    JOIN public.ministry_profiles p ON p.tenant_id = l.tenant_id AND p.published
    JOIN public.ministry_profile_fields n ON n.tenant_id = l.tenant_id AND n.field = 'name' AND n.visibility = 'public'
    WHERE l.visibility = 'public' AND NOT l.pin_check AND l.latitude IS NOT NULL AND l.latitude BETWEEN p_south AND p_north
      AND CASE WHEN p_west <= p_east THEN l.longitude BETWEEN p_west AND p_east ELSE l.longitude >= p_west OR l.longitude <= p_east END
      AND (p_name IS NULL OR strpos(lower(n.value #>> '{}'), lower(p_name)) > 0)
      AND (p_denomination IS NULL OR EXISTS (SELECT FROM public.ministry_profile_fields d
        WHERE d.tenant_id = l.tenant_id AND d.field = 'tradition' AND d.visibility = 'public' AND d.value #>> '{}' = p_denomination))
      AND (p_day IS NULL OR EXISTS (SELECT FROM public.ministry_locations s
        WHERE s.tenant_id = l.tenant_id AND s.visibility = 'public' AND s.services @> jsonb_build_array(jsonb_build_object('day', p_day))))
      AND (p_language IS NULL OR EXISTS (SELECT FROM public.ministry_profile_fields g
        WHERE g.tenant_id = l.tenant_id AND g.field = 'languages' AND g.visibility = 'public' AND g.value @> to_jsonb(p_language)))
      -- Every chosen thing must be offered.
      AND (p_access IS NULL OR EXISTS (SELECT FROM public.ministry_profile_fields a
        WHERE a.tenant_id = l.tenant_id AND a.field = 'accessibility' AND a.visibility = 'public' AND a.value @> p_access))
  ), few AS (SELECT count(*) <= 200 AS yes FROM venues)
  SELECT jsonb_build_object(
    'points', coalesce((SELECT jsonb_agg(jsonb_build_object('ministryId', v.tenant_id, 'name', v.name, 'venue', v.venue,
      'latitude', v.latitude, 'longitude', v.longitude) ORDER BY v.tenant_id, v.id) FROM venues v, few WHERE few.yes), '[]'),
    'clusters', coalesce((SELECT jsonb_agg(jsonb_build_object('count', c.total, 'latitude', c.latitude, 'longitude', c.longitude)
      ORDER BY c.latitude, c.longitude) FROM (
        SELECT count(*) AS total, avg(v.latitude) AS latitude, avg(v.longitude) AS longitude FROM venues v, few WHERE NOT few.yes
        GROUP BY floor(v.latitude / cell), floor(v.longitude / cell)) c), '[]'))
  INTO result;
  PERFORM set_config('app.church_directory_read', '', true);
  RETURN result;
END $function$;
REVOKE ALL ON FUNCTION public.church_directory_map(double precision,double precision,double precision,double precision,text,text,integer,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.church_directory_map(double precision,double precision,double precision,double precision,text,text,integer,text,jsonb) TO harvest_app;
