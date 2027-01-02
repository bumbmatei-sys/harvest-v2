-- Directory listings for ministries that are not churches, in the same table and the same staff review (nothing on screen yet; the directory switch is off
-- in production). Church features keep reading church listings only: their read and referral policies now say so, which covers every function behind them.
-- A ministry says where it is only if it chooses to (an area), and gets locations and pins only for venues it confirmed as public.
--> statement-breakpoint
ALTER TABLE "church_listing_reports" DROP CONSTRAINT "church_listing_report";--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "kind" text DEFAULT 'church' NOT NULL;--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "area_city" text;--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "area_region" text;--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "area_country" text;--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "venue_marks" text[];--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD CONSTRAINT "church_listing_area" CHECK ("church_directory_entries"."kind" in ('church','ministry_nonprofit','evangelist_missionary') and char_length("church_directory_entries"."area_city") <= 80 and char_length("church_directory_entries"."area_region") <= 80 and "church_directory_entries"."area_country" ~ '^[A-Z]{2}$' and ("church_directory_entries"."kind" <> 'church' or num_nonnulls("church_directory_entries"."area_city", "church_directory_entries"."area_region", "church_directory_entries"."area_country") = 0));--> statement-breakpoint
ALTER TABLE "church_listing_reports" ADD CONSTRAINT "church_listing_report" CHECK ("church_listing_reports"."kind" in ('wrong_details','closed','moved','duplicate','not_a_church','not_a_ministry','private_place') and char_length("church_listing_reports"."detail") <= 500);
--> statement-breakpoint
DO $$
DECLARE item record; original text; patched text; anchor text := '''app.church_directory_read''';
  replacement text := anchor || ',''app.ministry_directory_read''';
BEGIN
  FOR item IN SELECT unnest(ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()']) AS signature LOOP
    original := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(original, anchor, replacement);
    IF pg_catalog.length(patched) - pg_catalog.length(original) <> pg_catalog.length(replacement) - pg_catalog.length(anchor) THEN
      RAISE EXCEPTION 'Expected one reset insertion point in %', item.signature;
    END IF;
    EXECUTE patched;
  END LOOP;
  EXECUTE 'ALTER POLICY church_directory_list ON public.church_directory_entries USING (current_setting(''app.church_directory_read'', true) = ''on'' AND opted_in AND verified_at > now() - interval ''12 months 30 days'' AND kind = ''church'')';
  EXECUTE 'ALTER POLICY referral_read ON public.church_directory_entries USING (current_setting(''app.church_referral'', true) = ''on'' AND kind = ''church'')';
  EXECUTE 'ALTER POLICY referral_lock ON public.church_directory_entries USING (current_setting(''app.church_referral'', true) = ''on'' AND kind = ''church'')';
  EXECUTE format($p$CREATE POLICY ministry_directory_list ON public.church_directory_entries FOR SELECT TO %I
    USING (current_setting('app.ministry_directory_read', true) = 'on' AND kind <> 'church' AND opted_in AND verified_at > now() - interval '12 months 30 days')$p$, current_user);
END $$;
--> statement-breakpoint
-- Which kind of listing a ministry gets; null for one that gets none. Invoker rights: only for the definers below and in this file.
CREATE FUNCTION public.ministry_listing_kind(p_tenant uuid) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.tenant_id', true); result text;
BEGIN
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  SELECT CASE WHEN w.audience IN ('ministry_nonprofit', 'evangelist_missionary') THEN w.audience WHEN w.audience = 'creator' THEN NULL ELSE 'church' END
    INTO result FROM public.workspaces w WHERE w.tenant_id = p_tenant;
  PERFORM set_config('app.tenant_id', coalesce(prior, ''), true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.ministry_listing_kind(uuid) FROM PUBLIC;
--> statement-breakpoint
-- One place as one line (what staff approve), and the mark of one confirmed place: it changes with the address or the pin, so a changed place is a new one.
CREATE FUNCTION public.ministry_place_line(l public.ministry_locations) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT concat_ws(', ', nullif(l.address1, ''), nullif(l.address2, ''), nullif(l.city, ''), nullif(l.region, ''), nullif(l.postal_code, ''), nullif(l.country, ''))
$$;
CREATE FUNCTION public.ministry_place_mark(l public.ministry_locations) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT md5(concat_ws('|', l.id::text, public.ministry_place_line(l), l.latitude::text, l.longitude::text))
$$;
REVOKE ALL ON FUNCTION public.ministry_place_line(public.ministry_locations), public.ministry_place_mark(public.ministry_locations) FROM PUBLIC;
--> statement-breakpoint
-- What staff approve for a ministry that is not a church: its name, only the places it confirmed, and only the area it chose.
CREATE FUNCTION public.ministry_listing_facts(p_tenant uuid, p_marks text[], p_area jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object(
    'name', (SELECT f.value #>> '{}' FROM public.ministry_profile_fields f WHERE f.tenant_id = p_tenant AND f.field = 'name' AND f.visibility = 'public'),
    'addresses', (SELECT coalesce(jsonb_agg(public.ministry_place_line(l) ORDER BY public.ministry_place_line(l)), '[]')
      FROM public.ministry_locations l WHERE l.tenant_id = p_tenant AND l.visibility = 'public' AND public.ministry_place_mark(l) = ANY (p_marks)))
    || CASE WHEN coalesce(p_area, '{}') <> '{}' THEN jsonb_build_object('area', p_area) ELSE '{}' END
$$;
REVOKE ALL ON FUNCTION public.ministry_listing_facts(uuid,text[],jsonb) FROM PUBLIC;
--> statement-breakpoint
-- A church's facts are what they were (every public address), so no approved church is queued again by this.
CREATE OR REPLACE FUNCTION public.church_listing_facts(p_tenant uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(
    (SELECT public.ministry_listing_facts(p_tenant, e.venue_marks, jsonb_strip_nulls(jsonb_build_object('city', e.area_city, 'region', e.area_region, 'country', e.area_country)))
      FROM public.church_directory_entries e WHERE e.tenant_id = p_tenant AND e.kind <> 'church'),
    jsonb_build_object(
      'name', (SELECT f.value #>> '{}' FROM public.ministry_profile_fields f WHERE f.tenant_id = p_tenant AND f.field = 'name' AND f.visibility = 'public'),
      'addresses', (SELECT coalesce(jsonb_agg(a.line ORDER BY a.line), '[]') FROM (
        SELECT public.ministry_place_line(l) AS line FROM public.ministry_locations l WHERE l.tenant_id = p_tenant AND l.visibility = 'public') a)))
$$;
--> statement-breakpoint
-- Exactly what a ministry listing gives out: public profile fields, the chosen area, and only the places confirmed one by one (never a street
-- address). The owner's preview and the public card are this one function. Invoker rights, under the directory's read flag.
CREATE FUNCTION public.ministry_directory_projection(p_tenant uuid, p_kind text, p_area jsonb, p_marks text[]) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('ministryId', p.tenant_id, 'kind', p_kind, 'name', n.value #>> '{}', 'area', coalesce(p_area, '{}'),
    'fields', coalesce((SELECT jsonb_object_agg(f.field, f.value) FROM public.ministry_profile_fields f
      WHERE f.tenant_id = p.tenant_id AND f.visibility = 'public' AND f.field IN ('description','website','email','phone','socialLinks','languages')), '{}'),
    'locations', coalesce((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'city', l.city, 'region', l.region, 'country', l.country,
        'latitude', CASE WHEN NOT l.pin_check THEN l.latitude END, 'longitude', CASE WHEN NOT l.pin_check THEN l.longitude END) ORDER BY l.is_primary DESC, l.name, l.id)
      FROM public.ministry_locations l WHERE l.tenant_id = p.tenant_id AND l.visibility = 'public' AND public.ministry_place_mark(l) = ANY (p_marks)), '[]'))
  FROM public.ministry_profiles p
  JOIN public.ministry_profile_fields n ON n.tenant_id = p.tenant_id AND n.field = 'name' AND n.visibility = 'public'
  WHERE p.tenant_id = p_tenant AND p.published
$$;
REVOKE ALL ON FUNCTION public.ministry_directory_projection(uuid,text,jsonb,text[]) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.ministry_directory_card(p_tenant uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.ministry_directory_projection(e.tenant_id, e.kind, jsonb_strip_nulls(jsonb_build_object('city', e.area_city, 'region', e.area_region, 'country', e.area_country)), e.venue_marks)
  FROM public.church_directory_entries e
  WHERE e.tenant_id = p_tenant AND e.kind <> 'church' AND e.opted_in AND e.verified_at > now() - interval '12 months 30 days'
$$;
REVOKE ALL ON FUNCTION public.ministry_directory_card(uuid) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.ministry_directory_get(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.church_directory_read', 'on', true);
  PERFORM set_config('app.ministry_directory_read', 'on', true);
  result := public.ministry_directory_card(p_tenant);
  PERFORM set_config('app.ministry_directory_read', '', true);
  PERFORM set_config('app.church_directory_read', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
-- By name, and by a place the ministry itself made public: its area, or a confirmed venue's city or region. One with no place matches no place.
CREATE FUNCTION public.ministry_directory_search(p_kind text, p_name text, p_place text, p_after uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF length(p_name) > 120 OR length(p_place) > 120 THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.church_directory_read', 'on', true);
  PERFORM set_config('app.ministry_directory_read', 'on', true);
  WITH matches AS MATERIALIZED (
    SELECT e.tenant_id
    FROM public.church_directory_entries e
    JOIN public.ministry_profiles p ON p.tenant_id = e.tenant_id AND p.published
    JOIN public.ministry_profile_fields n ON n.tenant_id = e.tenant_id AND n.field = 'name' AND n.visibility = 'public'
    WHERE e.kind <> 'church' AND e.opted_in AND e.verified_at > now() - interval '12 months 30 days'
      AND (p_kind IS NULL OR e.kind = p_kind) AND (p_after IS NULL OR e.tenant_id > p_after)
      AND (p_name IS NULL OR strpos(lower(n.value #>> '{}'), lower(p_name)) > 0)
      AND (p_place IS NULL
        OR strpos(lower(e.area_city), lower(p_place)) > 0 OR strpos(lower(e.area_region), lower(p_place)) > 0 OR e.area_country = upper(p_place)
        OR EXISTS (SELECT FROM public.ministry_locations l WHERE l.tenant_id = e.tenant_id AND l.visibility = 'public' AND public.ministry_place_mark(l) = ANY (e.venue_marks)
          AND (strpos(lower(l.city), lower(p_place)) > 0 OR strpos(lower(l.region), lower(p_place)) > 0)))
    ORDER BY e.tenant_id LIMIT 51
  )
  SELECT coalesce(jsonb_agg(public.ministry_directory_card(m.tenant_id) ORDER BY m.tenant_id), '[]') INTO result FROM matches m;
  PERFORM set_config('app.ministry_directory_read', '', true);
  PERFORM set_config('app.church_directory_read', '', true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.ministry_directory_get(uuid), public.ministry_directory_search(text,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ministry_directory_get(uuid), public.ministry_directory_search(text,text,text,uuid) TO harvest_app;
--> statement-breakpoint
-- The owner's listing, now with the area, the places confirmed one by one, and 'preview': what would become public, writing nothing.
DROP FUNCTION public.church_listing_owner(uuid,text,text,text);
CREATE FUNCTION public.church_listing_owner(p_tenant uuid, p_action text, p_method text, p_evidence text, p_area jsonb DEFAULT NULL, p_venue boolean DEFAULT true, p_places uuid[] DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb; ready boolean; facts jsonb; listing_kind text;
  area jsonb; city text; region text; country text; marks text[]; before public.church_directory_entries;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF actor IS NULL OR p_tenant IS NULL OR p_action IS NULL OR p_action NOT IN ('read', 'claim', 'confirm', 'preview') OR p_venue IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.access_tenant', p_tenant::text, true);
  PERFORM 1 FROM public.workspace_members m
    WHERE m.tenant_id = p_tenant AND m.user_id = actor AND public.access_role(p_tenant, actor, 'settings', m.role_id) = ANY (CASE WHEN p_action = 'read' THEN ARRAY['owner','admin'] ELSE ARRAY['owner'] END) FOR SHARE;
  IF NOT FOUND THEN PERFORM set_config('app.access_tenant', '', true); RETURN NULL; END IF;
  listing_kind := public.ministry_listing_kind(p_tenant);
  -- Only what was sent in this call: never the account's city, a device or a contact.
  city := nullif(btrim(p_area ->> 'city'), ''); region := nullif(btrim(p_area ->> 'region'), ''); country := upper(nullif(btrim(p_area ->> 'country'), ''));
  area := jsonb_strip_nulls(jsonb_build_object('city', city, 'region', region, 'country', country));
  IF p_action IN ('claim', 'preview') AND (listing_kind IS NULL OR (listing_kind = 'church' AND (NOT p_venue OR area <> '{}'))) THEN
    PERFORM set_config('app.access_tenant', '', true);
    RETURN jsonb_build_object('refused', CASE WHEN listing_kind IS NULL THEN 'kind' ELSE 'venue' END);
  END IF;
  -- Only a published page with a public name can be checked and shown.
  PERFORM set_config('app.church_directory_read', 'on', true);
  -- A ministry that is not a church shows a place only when it names that place in this call.
  IF p_action IN ('claim', 'preview') AND listing_kind <> 'church' THEN
    SELECT coalesce(array_agg(public.ministry_place_mark(l)), '{}') INTO marks FROM public.ministry_locations l
      WHERE l.tenant_id = p_tenant AND l.visibility = 'public' AND l.id = ANY (p_places);
    IF cardinality(marks) <> (SELECT count(DISTINCT x) FROM unnest(coalesce(p_places, '{}')) x) THEN
      PERFORM set_config('app.church_directory_read', '', true);
      PERFORM set_config('app.access_tenant', '', true);
      RETURN jsonb_build_object('refused', 'venue');
    END IF;
    facts := public.ministry_listing_facts(p_tenant, marks, area);
  ELSE
    facts := public.church_listing_facts(p_tenant);
  END IF;
  ready := facts->>'name' IS NOT NULL AND EXISTS (SELECT FROM public.ministry_profiles p WHERE p.tenant_id = p_tenant AND p.published);
  PERFORM set_config('app.church_directory_read', '', true);
  IF p_action = 'claim' AND ready THEN
    IF p_method IS NULL THEN PERFORM set_config('app.access_tenant', '', true); RETURN NULL; END IF;
    IF listing_kind <> 'church' THEN p_venue := cardinality(marks) > 0; END IF;
    SELECT * INTO before FROM public.church_directory_entries WHERE tenant_id = p_tenant FOR UPDATE;
    INSERT INTO public.church_directory_entries AS e (tenant_id, opted_in, claim_method, claim_evidence, public_venues_confirmed_at, submitted_at, kind, area_city, area_region, area_country, venue_marks)
    VALUES (p_tenant, true, p_method, p_evidence, CASE WHEN p_venue THEN now() END, now(), listing_kind, city, region, country, marks)
    ON CONFLICT (tenant_id) DO UPDATE SET opted_in = true, claim_method = excluded.claim_method, claim_evidence = excluded.claim_evidence,
      public_venues_confirmed_at = excluded.public_venues_confirmed_at, submitted_at = excluded.submitted_at,
      kind = excluded.kind, area_city = excluded.area_city, area_region = excluded.area_region, area_country = excluded.area_country, venue_marks = excluded.venue_marks,
      -- Coming back after opting out: listed at once only when nothing changed since staff last approved it. A newly confirmed place waits for staff.
      verified_at = CASE WHEN e.kind = excluded.kind AND (excluded.venue_marks IS NULL OR excluded.venue_marks <@ coalesce(e.venue_marks, '{}'))
        AND (e.opted_in OR e.verified_facts = facts) THEN e.verified_at END,
      rejected_reason = CASE WHEN e.suspended_at IS NULL THEN NULL ELSE e.rejected_reason END;
    -- What was taken back is not kept with the approval either: a place no longer confirmed, an area no longer said. Saying it again is checked again.
    IF listing_kind <> 'church' AND before.verified_facts IS NOT NULL THEN
      UPDATE public.church_directory_entries SET verified_facts = jsonb_set(
          before.verified_facts - CASE WHEN before.verified_facts -> 'area' IS DISTINCT FROM facts -> 'area' THEN 'area' ELSE '' END, '{addresses}',
          coalesce((SELECT jsonb_agg(x ORDER BY x) FROM jsonb_array_elements_text(before.verified_facts -> 'addresses') x WHERE facts -> 'addresses' ? x), '[]'))
        WHERE tenant_id = p_tenant;
    END IF;
  ELSIF p_action = 'confirm' THEN
    UPDATE public.church_directory_entries SET verified_at = now()
      WHERE tenant_id = p_tenant AND opted_in AND verified_at IS NOT NULL AND suspended_at IS NULL;
  END IF;
  PERFORM set_config('app.church_directory_read', 'on', true);
  IF p_action <> 'preview' THEN facts := public.church_listing_facts(p_tenant); END IF;
  SELECT jsonb_build_object('optedIn', e.opted_in, 'published', ready,
      'changePending', e.verified_at IS NOT NULL AND e.verified_facts IS NOT NULL AND e.verified_facts <> facts, 'method', e.claim_method, 'evidence', e.claim_evidence,
      'publicVenues', e.public_venues_confirmed_at IS NOT NULL, 'verifiedAt', e.verified_at, 'expiresAt', e.verified_at + interval '12 months',
      'hiddenAt', e.verified_at + interval '12 months 30 days',
      'reason', e.rejected_reason,
      'state', CASE WHEN e.suspended_at IS NOT NULL THEN 'suspended' WHEN NOT e.opted_in THEN 'off'
        WHEN e.verified_at + interval '12 months' > now() + interval '30 days' THEN 'listed'
        WHEN e.verified_at > now() - interval '12 months 30 days' THEN 'due' WHEN e.verified_at IS NOT NULL THEN 'expired'
        WHEN e.rejected_reason IS NOT NULL THEN 'rejected' ELSE 'pending' END)
    INTO result FROM public.church_directory_entries e WHERE e.tenant_id = p_tenant;
  result := coalesce(result, jsonb_build_object('optedIn', false, 'state', 'off', 'publicVenues', false, 'published', ready, 'changePending', false))
    || jsonb_build_object('kind', listing_kind);
  IF listing_kind <> 'church' THEN
    IF p_action <> 'preview' THEN
      SELECT jsonb_strip_nulls(jsonb_build_object('city', e.area_city, 'region', e.area_region, 'country', e.area_country)), e.venue_marks
        INTO area, marks FROM public.church_directory_entries e WHERE e.tenant_id = p_tenant;
    END IF;
    result := result || jsonb_build_object('area', coalesce(area, '{}'),
      'public', public.ministry_directory_projection(p_tenant, listing_kind, coalesce(area, '{}'), marks),
      -- Each public place of the page, and whether the Directory shows it: one not confirmed is not shown, whatever was confirmed before.
      'places', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'city', l.city, 'shown', coalesce(public.ministry_place_mark(l) = ANY (marks), false))
          ORDER BY l.is_primary DESC, l.name, l.id)
        FROM public.ministry_locations l WHERE l.tenant_id = p_tenant AND l.visibility = 'public'), '[]'));
  END IF;
  PERFORM set_config('app.church_directory_read', '', true);
  PERFORM set_config('app.access_tenant', '', true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.church_listing_owner(uuid,text,text,text,jsonb,boolean,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.church_listing_owner(uuid,text,text,text,jsonb,boolean,uuid[]) TO harvest_app;
--> statement-breakpoint
-- The older opt-in writes the kind too, and leaving the directory takes the area with it. Reports reach ministry listings; staff see kind and area.
DO $$
DECLARE definition text; patched text; pair text[];
BEGIN
  FOR pair IN SELECT ARRAY[v.signature, v.anchor, v.replacement] FROM (VALUES
    ('public.church_directory_opt_in(uuid,boolean)',
      $a$INSERT INTO public.church_directory_entries (tenant_id, opted_in) VALUES (p_tenant, p_opted_in)
    ON CONFLICT (tenant_id) DO UPDATE SET opted_in = excluded.opted_in;$a$,
      $r$IF p_opted_in AND public.ministry_listing_kind(p_tenant) IS NULL THEN PERFORM set_config('app.access_tenant', '', true); RETURN false; END IF;
    INSERT INTO public.church_directory_entries AS e (tenant_id, opted_in, kind) VALUES (p_tenant, p_opted_in, coalesce(public.ministry_listing_kind(p_tenant), 'church'))
    ON CONFLICT (tenant_id) DO UPDATE SET opted_in = excluded.opted_in,
      area_city = CASE WHEN excluded.opted_in THEN e.area_city END, area_region = CASE WHEN excluded.opted_in THEN e.area_region END, area_country = CASE WHEN excluded.opted_in THEN e.area_country END,
      -- A ministry that is not a church leaves nothing behind: coming back is checked again.
      venue_marks = CASE WHEN excluded.opted_in THEN e.venue_marks END,
      verified_facts = CASE WHEN excluded.opted_in OR e.kind = 'church' THEN e.verified_facts END,
      verified_at = CASE WHEN excluded.opted_in OR e.kind = 'church' THEN e.verified_at END,
      public_venues_confirmed_at = CASE WHEN excluded.opted_in OR e.kind = 'church' THEN e.public_venues_confirmed_at END,
      claim_method = CASE WHEN excluded.opted_in OR e.kind = 'church' THEN e.claim_method END, claim_evidence = CASE WHEN excluded.opted_in OR e.kind = 'church' THEN e.claim_evidence END;$r$),
    ('public.church_listing_report(uuid,text,text)',
      $a$listed := public.church_directory_card(p_tenant) IS NOT NULL;$a$,
      $r$PERFORM set_config('app.ministry_directory_read', 'on', true);
  listed := public.church_directory_card(p_tenant) IS NOT NULL OR public.ministry_directory_card(p_tenant) IS NOT NULL;
  PERFORM set_config('app.ministry_directory_read', '', true);$r$),
    ('public.platform_church_directory_queue(text,integer)',
      $a$'publicVenues', q.public_venues_confirmed_at IS NOT NULL,$a$,
      $r$'publicVenues', q.public_venues_confirmed_at IS NOT NULL) || CASE WHEN q.kind = 'church' THEN '{}'::jsonb ELSE jsonb_build_object('kind', q.kind,
    'area', jsonb_strip_nulls(jsonb_build_object('city', q.area_city, 'region', q.area_region, 'country', q.area_country))) END || jsonb_build_object($r$),
    ('public.platform_church_directory_queue(text,integer)',
      $a$FROM public.ministry_locations l WHERE l.tenant_id = q.tenant_id AND l.visibility = 'public'), '[]'),$a$,
      $r$FROM public.ministry_locations l WHERE l.tenant_id = q.tenant_id AND l.visibility = 'public' AND (q.kind = 'church' OR public.ministry_place_mark(l) = ANY (q.venue_marks))), '[]'),$r$)
  ) AS v(signature, anchor, replacement) LOOP
    definition := pg_get_functiondef(pair[1]::regprocedure);
    patched := replace(definition, pair[2], pair[3]);
    IF definition = patched THEN RAISE EXCEPTION 'ministry listing: missing anchor in %', pair[1]; END IF;
    EXECUTE patched;
  END LOOP;
END $$;
--> statement-breakpoint
-- A ministry that changes what kind it is leaves the directory and is checked again when it comes back.
CREATE FUNCTION public.ministry_kind_leaves_directory() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.access_tenant', true); next text;
BEGIN
  next := CASE WHEN NEW.audience IN ('ministry_nonprofit', 'evangelist_missionary') THEN NEW.audience WHEN NEW.audience = 'creator' THEN NULL ELSE 'church' END;
  IF next IS DISTINCT FROM (CASE WHEN OLD.audience IN ('ministry_nonprofit', 'evangelist_missionary') THEN OLD.audience WHEN OLD.audience = 'creator' THEN NULL ELSE 'church' END) THEN
    PERFORM set_config('app.access_tenant', NEW.tenant_id::text, true);
    UPDATE public.church_directory_entries SET opted_in = false, verified_at = NULL, verified_facts = NULL, area_city = NULL, area_region = NULL, area_country = NULL,
      venue_marks = NULL, public_venues_confirmed_at = NULL, claim_method = NULL, claim_evidence = NULL, kind = coalesce(next, 'church') WHERE tenant_id = NEW.tenant_id;
    PERFORM set_config('app.access_tenant', coalesce(prior, ''), true);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.ministry_kind_leaves_directory() FROM PUBLIC;
CREATE TRIGGER ministry_kind_leaves_directory AFTER UPDATE OF audience ON public.workspaces FOR EACH ROW EXECUTE FUNCTION public.ministry_kind_leaves_directory();
--> statement-breakpoint
-- A page made unlisted leaves the directory (0286); a ministry that is not a church also leaves nothing behind.
CREATE OR REPLACE FUNCTION public.unlisted_leaves_directory() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.access_tenant', true);
BEGIN
  PERFORM set_config('app.access_tenant', NEW.tenant_id::text, true);
  UPDATE public.church_directory_entries SET opted_in = false WHERE tenant_id = NEW.tenant_id AND opted_in;
  UPDATE public.church_directory_entries SET verified_at = NULL, verified_facts = NULL, area_city = NULL, area_region = NULL, area_country = NULL,
    venue_marks = NULL, public_venues_confirmed_at = NULL, claim_method = NULL, claim_evidence = NULL WHERE tenant_id = NEW.tenant_id AND kind <> 'church';
  PERFORM set_config('app.access_tenant', coalesce(prior, ''), true);
  RETURN NULL;
END $$;
--> statement-breakpoint
-- A place removed, no longer public or changed loses its confirmation and its line in what staff approved.
CREATE FUNCTION public.ministry_place_taken_back() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.access_tenant', true); reading text := current_setting('app.church_directory_read', true);
  entry public.church_directory_entries; kept text[]; lines jsonb;
BEGIN
  PERFORM set_config('app.access_tenant', OLD.tenant_id::text, true);
  SELECT * INTO entry FROM public.church_directory_entries WHERE tenant_id = OLD.tenant_id AND kind <> 'church' FOR UPDATE;
  IF FOUND THEN
    PERFORM set_config('app.church_directory_read', 'on', true);
    SELECT coalesce(array_agg(public.ministry_place_mark(l)), '{}'), coalesce(jsonb_agg(public.ministry_place_line(l)), '[]') INTO kept, lines
      FROM public.ministry_locations l WHERE l.tenant_id = OLD.tenant_id AND l.visibility = 'public' AND public.ministry_place_mark(l) = ANY (entry.venue_marks);
    PERFORM set_config('app.church_directory_read', coalesce(reading, ''), true);
    UPDATE public.church_directory_entries SET venue_marks = kept, public_venues_confirmed_at = CASE WHEN cardinality(kept) > 0 THEN public_venues_confirmed_at END,
      verified_facts = CASE WHEN verified_facts IS NOT NULL THEN jsonb_set(verified_facts, '{addresses}',
        coalesce((SELECT jsonb_agg(x ORDER BY x) FROM jsonb_array_elements_text(verified_facts -> 'addresses') x WHERE lines ? x), '[]')) END
      WHERE tenant_id = OLD.tenant_id;
  END IF;
  PERFORM set_config('app.access_tenant', coalesce(prior, ''), true);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.ministry_place_taken_back() FROM PUBLIC;
CREATE TRIGGER ministry_place_taken_back AFTER UPDATE OR DELETE ON public.ministry_locations FOR EACH ROW EXECUTE FUNCTION public.ministry_place_taken_back();
--> statement-breakpoint
-- Listings that already exist take their ministry's kind. One that is not a church's was approved as a church: it leaves, and is checked again when
-- claimed anew. A creator's leaves too (creators get no listing). Nothing is deleted; approvals are emptied.
DO $$
DECLARE item record; prior text := current_setting('app.access_tenant', true); found text;
BEGIN
  PERFORM set_config('app.church_directory_staff', 'on', true);
  PERFORM set_config('app.closing_exempt', 'on', true);
  FOR item IN SELECT tenant_id FROM public.church_directory_entries LOOP
    PERFORM set_config('app.access_tenant', item.tenant_id::text, true);
    found := public.ministry_listing_kind(item.tenant_id);
    UPDATE public.church_directory_entries SET kind = coalesce(found, 'church') WHERE tenant_id = item.tenant_id;
    IF found IS DISTINCT FROM 'church' THEN
      UPDATE public.church_directory_entries SET opted_in = false, verified_at = NULL, verified_facts = NULL, public_venues_confirmed_at = NULL,
        claim_method = NULL, claim_evidence = NULL WHERE tenant_id = item.tenant_id;
    END IF;
  END LOOP;
  PERFORM set_config('app.closing_exempt', '', true);
  PERFORM set_config('app.church_directory_staff', '', true);
  PERFORM set_config('app.access_tenant', coalesce(prior, ''), true);
END $$;
