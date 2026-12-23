ALTER TABLE "inquiries" DROP CONSTRAINT "inquiry_shape";--> statement-breakpoint
ALTER TABLE "inquiries" ADD COLUMN "travel" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "inquiries" ADD COLUMN "pay" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiry_terms" CHECK ("inquiries"."travel" in ('','covered','not_covered','discuss') and "inquiries"."pay" in ('','volunteer','honorarium','paid','discuss'));--> statement-breakpoint
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiry_shape" CHECK ("inquiries"."status" in ('sent','accepted','declined','withdrawn','expired') and ("inquiries"."status" = 'withdrawn' or char_length("inquiries"."message") >= 1) and char_length("inquiries"."message") <= 1000 and char_length("inquiries"."reply") <= 1000 and char_length("inquiries"."role") <= 80 and char_length("inquiries"."place") <= 120 and ("inquiries"."ends_on" is null or "inquiries"."starts_on" <= "inquiries"."ends_on"));
--> statement-breakpoint
-- U06. A request or invitation with no answer after 30 days reads as "expired" ("No answer"); no job is needed. The recipient's list drops it, the
-- sender's shows it, an answer is refused, and the same person may write again (the old one is stored as expired then).
CREATE FUNCTION public.inquiry_status(p_status text, p_created_at timestamptz) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN p_status = 'sent' AND p_created_at <= now() - interval '30 days' THEN 'expired' ELSE p_status END
$$;
REVOKE ALL ON FUNCTION public.inquiry_status(text,timestamptz) FROM PUBLIC;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.inquiry_invite(p_tenant uuid, p_minister uuid, p_input jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); church_name text; outcome text := 'missing'; target record;
BEGIN
  IF actor IS NULL OR NOT public.account_lock_present(actor) THEN RETURN outcome; END IF;
  church_name := public.inquiry_church_actor(p_tenant);
  IF church_name IS NOT NULL AND public.minister_card(p_minister, true) IS NOT NULL THEN
    -- One decision at a time for one church, so the daily limit cannot be raced past.
    PERFORM pg_advisory_xact_lock(hashtextextended('inquiry:' || p_tenant::text, 0));
    SELECT m.user_id, m.availability INTO target FROM public.minister_profiles m WHERE m.id = p_minister;
    IF target.availability = 'not_accepting' OR EXISTS (SELECT FROM public.inquiry_blocks b WHERE b.blocker_user_id = target.user_id AND b.blocked_tenant_id = p_tenant) THEN
      outcome := 'unavailable';
    ELSIF EXISTS (SELECT FROM public.inquiries i WHERE i.sender_tenant_id = p_tenant AND i.minister_id = p_minister AND public.inquiry_status(i.status, i.created_at) = 'sent') THEN
      outcome := 'pending';
    ELSIF (SELECT count(*) FROM public.inquiries i WHERE i.sender_tenant_id = p_tenant AND i.created_at > now() - interval '1 day') >= 10 THEN
      outcome := 'limited';
    ELSE
      -- One that had no answer is closed for good, so a new one can be open.
      UPDATE public.inquiries SET status = 'expired' WHERE sender_tenant_id = p_tenant AND minister_id = p_minister AND status = 'sent';
      INSERT INTO public.inquiries (minister_id, sender_id, sender_tenant_id, sender_name, role, message, starts_on, ends_on, online, place, travel, pay)
        VALUES (p_minister, actor, p_tenant, church_name, coalesce(p_input->>'role', ''), p_input->>'message',
          (p_input->>'startsOn')::date, (p_input->>'endsOn')::date, coalesce((p_input->>'online')::boolean, false), coalesce(p_input->>'place', ''),
          coalesce(p_input->>'travel', ''), coalesce(p_input->>'pay', ''));
      outcome := 'sent';
    END IF;
  END IF;
  PERFORM public.inquiry_close();
  RETURN outcome;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.inquiry_invitations(p_tenant uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE result jsonb;
BEGIN
  IF public.inquiry_church_actor(p_tenant) IS NOT NULL THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'ministerId', i.minister_id, 'name', public.minister_card(i.minister_id, true)->>'displayName',
      'role', i.role, 'message', i.message, 'startsOn', i.starts_on, 'endsOn', i.ends_on, 'online', i.online, 'place', i.place, 'travel', i.travel, 'pay', i.pay,
      'status', public.inquiry_status(i.status, i.created_at), 'reply', i.reply, 'createdAt', i.created_at) ORDER BY i.created_at DESC, i.id), '[]')
    INTO result FROM (SELECT * FROM public.inquiries WHERE sender_tenant_id = p_tenant ORDER BY created_at DESC, id LIMIT 100) i;
  END IF;
  PERFORM public.inquiry_close();
  RETURN result;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.inquiry_withdraw(p_tenant uuid, p_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE changed integer := 0;
BEGIN
  IF public.inquiry_church_actor(p_tenant) IS NOT NULL THEN
    UPDATE public.inquiries SET status = 'withdrawn', answered_at = now() WHERE id = p_id AND sender_tenant_id = p_tenant AND public.inquiry_status(status, created_at) = 'sent';
    GET DIAGNOSTICS changed = ROW_COUNT;
  END IF;
  PERFORM public.inquiry_close();
  RETURN changed > 0;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.inquiry_church_send(p_tenant uuid, p_purpose text, p_message text, p_share_email boolean, p_on date)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); outcome text := 'missing'; listed boolean; person record;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR NOT public.account_lock_present(actor) THEN RETURN outcome; END IF;
  SELECT u.name, u.email INTO person FROM public.users u WHERE u.id = actor;
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.church_directory_read', 'on', true);
  listed := public.church_directory_card(p_tenant) IS NOT NULL;
  PERFORM set_config('app.church_directory_read', '', true);
  PERFORM set_config('app.inquiries', 'on', true);
  IF listed THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('inquiry:' || actor, 0));
    -- A blocked person gets the answer anyone gets when a request cannot be delivered.
    IF EXISTS (SELECT FROM public.inquiry_blocks b WHERE b.blocker_tenant_id = p_tenant AND b.blocked_user_id = actor) THEN
      outcome := 'missing';
    ELSIF EXISTS (SELECT FROM public.inquiries i WHERE i.sender_id = actor AND i.church_id = p_tenant AND public.inquiry_status(i.status, i.created_at) = 'sent') THEN
      outcome := 'pending';
    ELSIF (SELECT count(*) FROM public.inquiries i WHERE i.sender_id = actor AND i.church_id IS NOT NULL AND i.created_at > now() - interval '1 day') >= 10 THEN
      outcome := 'limited';
    ELSE
      UPDATE public.inquiries SET status = 'expired' WHERE sender_id = actor AND church_id = p_tenant AND status = 'sent';
      INSERT INTO public.inquiries (church_id, sender_id, sender_name, sender_email, purpose, message, starts_on)
        VALUES (p_tenant, actor, person.name, CASE WHEN p_share_email THEN person.email ELSE '' END, p_purpose, p_message, CASE WHEN p_purpose = 'visit' THEN p_on END);
      outcome := 'sent';
    END IF;
  END IF;
  PERFORM public.inquiry_close();
  RETURN outcome;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.inquiry_church_list(p_tenant uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE result jsonb;
BEGIN
  IF public.inquiry_church_actor(p_tenant) IS NOT NULL THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.sender_name, 'email', nullif(i.sender_email, ''), 'purpose', i.purpose,
      'visitOn', i.starts_on, 'message', i.message, 'status', public.inquiry_status(i.status, i.created_at), 'reply', i.reply, 'createdAt', i.created_at) ORDER BY i.created_at DESC, i.id), '[]')
    INTO result FROM (SELECT * FROM public.inquiries WHERE church_id = p_tenant AND public.inquiry_status(status, created_at) NOT IN ('withdrawn', 'expired') ORDER BY created_at DESC, id LIMIT 100) i;
  END IF;
  PERFORM public.inquiry_close();
  RETURN result;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.inquiry_church_open_count(p_tenant uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE result integer;
BEGIN
  IF public.inquiry_church_actor(p_tenant) IS NOT NULL THEN
    SELECT count(*)::integer INTO result FROM public.inquiries WHERE church_id = p_tenant AND public.inquiry_status(status, created_at) = 'sent';
  END IF;
  PERFORM public.inquiry_close();
  RETURN result;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.inquiry_church_answer(p_tenant uuid, p_id uuid, p_status text, p_reply text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE changed integer := 0;
BEGIN
  IF p_status IN ('accepted', 'declined') AND public.inquiry_church_actor(p_tenant) IS NOT NULL THEN
    IF EXISTS (SELECT FROM public.inquiries WHERE id = p_id AND church_id = p_tenant AND public.inquiry_status(status, created_at) = 'expired') THEN
      RAISE EXCEPTION 'inquiry expired' USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.inquiries SET status = p_status, reply = coalesce(p_reply, ''), answered_at = now() WHERE id = p_id AND church_id = p_tenant AND status = 'sent';
    GET DIAGNOSTICS changed = ROW_COUNT;
  END IF;
  PERFORM public.inquiry_close();
  RETURN changed > 0;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.inquiry_mine()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.user_id', coalesce(actor, ''), true);
  PERFORM set_config('app.inquiries', 'on', true);
  SELECT jsonb_build_object(
    'received', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'name', i.sender_name, 'role', i.role, 'message', i.message,
        'startsOn', i.starts_on, 'endsOn', i.ends_on, 'online', i.online, 'place', i.place, 'travel', i.travel, 'pay', i.pay, 'status', i.status, 'reply', i.reply,
        'reported', i.reported_at IS NOT NULL, 'createdAt', i.created_at) ORDER BY i.created_at DESC, i.id)
      FROM (SELECT x.* FROM public.inquiries x JOIN public.minister_profiles m ON m.id = x.minister_id
        WHERE m.user_id = actor AND public.inquiry_status(x.status, x.created_at) NOT IN ('withdrawn', 'expired')
          AND NOT EXISTS (SELECT FROM public.inquiry_blocks b WHERE b.blocker_user_id = actor AND b.blocked_tenant_id = x.sender_tenant_id)
        ORDER BY x.created_at DESC, x.id LIMIT 100) i), '[]'),
    'sent', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'ministryId', i.church_id, 'purpose', i.purpose, 'visitOn', i.starts_on, 'message', i.message,
        'status', public.inquiry_status(i.status, i.created_at), 'reply', i.reply, 'createdAt', i.created_at) ORDER BY i.created_at DESC, i.id)
      FROM (SELECT * FROM public.inquiries WHERE sender_id = actor AND church_id IS NOT NULL AND status <> 'withdrawn' ORDER BY created_at DESC, id LIMIT 100) i), '[]'))
  INTO result WHERE actor IS NOT NULL;
  PERFORM public.inquiry_close();
  RETURN result;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.inquiry_mine_act(p_id uuid, p_action text, p_reply text, p_reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); found_row record; done boolean := false;
BEGIN
  IF actor IS NULL OR NOT public.account_lock_present(actor) THEN RETURN false; END IF;
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.inquiries', 'on', true);
  SELECT i.id, i.status, i.sender_tenant_id INTO found_row FROM public.inquiries i JOIN public.minister_profiles m ON m.id = i.minister_id
    WHERE i.id = p_id AND m.user_id = actor AND i.status <> 'withdrawn' FOR UPDATE OF i;
  IF found_row.id IS NOT NULL THEN
    IF p_action IN ('accept', 'decline') AND EXISTS (SELECT FROM public.inquiries i WHERE i.id = p_id AND public.inquiry_status(i.status, i.created_at) = 'expired') THEN
      RAISE EXCEPTION 'inquiry expired' USING ERRCODE = 'P0001';
    END IF;
    IF p_action IN ('accept', 'decline') AND found_row.status = 'sent' THEN
      UPDATE public.inquiries SET status = CASE p_action WHEN 'accept' THEN 'accepted' ELSE 'declined' END, reply = coalesce(p_reply, ''), answered_at = now() WHERE id = p_id;
      done := true;
    ELSIF p_action = 'block' THEN
      INSERT INTO public.inquiry_blocks (blocker_user_id, blocked_tenant_id) VALUES (actor, found_row.sender_tenant_id) ON CONFLICT DO NOTHING;
      UPDATE public.inquiries i SET status = 'declined', answered_at = now() FROM public.minister_profiles m
        WHERE m.id = i.minister_id AND m.user_id = actor AND i.sender_tenant_id = found_row.sender_tenant_id AND i.status = 'sent';
      done := true;
    ELSIF p_action = 'report' AND p_reason IS NOT NULL THEN
      UPDATE public.inquiries SET report_reason = p_reason, reported_at = coalesce(reported_at, now()) WHERE id = p_id;
      done := true;
    END IF;
  END IF;
  PERFORM public.inquiry_close();
  RETURN done;
END $function$;
--> statement-breakpoint
-- The map and the nearby list also narrow by denomination and by the day a service is held.
DROP FUNCTION public.church_directory_nearby(double precision,double precision,double precision,double precision,double precision,double precision,double precision,text,double precision,uuid);
CREATE FUNCTION public.church_directory_nearby(p_lat double precision, p_lng double precision, p_radius_km double precision, p_west double precision, p_south double precision, p_east double precision, p_north double precision, p_name text, p_after_km double precision, p_after uuid, p_denomination text DEFAULT NULL, p_day integer DEFAULT NULL)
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
    ORDER BY t.km, t.tenant_id LIMIT 21
  )
  SELECT coalesce(jsonb_agg(public.church_directory_card(m.tenant_id) || jsonb_build_object('km', m.km) ORDER BY m.km, m.tenant_id), '[]')
  INTO result FROM matches m;
  PERFORM set_config('app.church_directory_read', '', true);
  RETURN result;
END $function$;
REVOKE ALL ON FUNCTION public.church_directory_nearby(double precision,double precision,double precision,double precision,double precision,double precision,double precision,text,double precision,uuid,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.church_directory_nearby(double precision,double precision,double precision,double precision,double precision,double precision,double precision,text,double precision,uuid,text,integer) TO harvest_app;
--> statement-breakpoint
-- The map and the nearby list also narrow by denomination and by the day a service is held.
DROP FUNCTION public.church_directory_map(double precision,double precision,double precision,double precision,text);
CREATE FUNCTION public.church_directory_map(p_west double precision, p_south double precision, p_east double precision, p_north double precision, p_name text, p_denomination text DEFAULT NULL, p_day integer DEFAULT NULL)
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
REVOKE ALL ON FUNCTION public.church_directory_map(double precision,double precision,double precision,double precision,text,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.church_directory_map(double precision,double precision,double precision,double precision,text,text,integer) TO harvest_app;
