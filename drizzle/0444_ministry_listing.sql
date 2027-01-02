-- Directory listings for ministries that are not churches, in the same table and the same staff review (nothing on screen yet; the directory switch is off
-- in production). Church features keep reading church listings only: their read and referral policies now say so, which covers every function behind them.
-- A ministry says where it is only if it chooses to (an area), and gets locations and pins only for venues it confirmed as public.
ALTER TABLE "church_listing_reports" DROP CONSTRAINT "church_listing_report";--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "kind" text DEFAULT 'church' NOT NULL;--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "area_city" text;--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "area_region" text;--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "area_country" text;--> statement-breakpoint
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
-- Staff approve the area too; a church's facts are unchanged, so no approved listing is queued again by this.
CREATE OR REPLACE FUNCTION public.church_listing_facts(p_tenant uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object(
    'name', (SELECT f.value #>> '{}' FROM public.ministry_profile_fields f WHERE f.tenant_id = p_tenant AND f.field = 'name' AND f.visibility = 'public'),
    'addresses', (SELECT coalesce(jsonb_agg(a.line ORDER BY a.line), '[]') FROM (
      SELECT concat_ws(', ', nullif(l.address1, ''), nullif(l.address2, ''), nullif(l.city, ''), nullif(l.region, ''), nullif(l.postal_code, ''), nullif(l.country, '')) AS line
      FROM public.ministry_locations l WHERE l.tenant_id = p_tenant AND l.visibility = 'public') a))
    || coalesce((SELECT jsonb_build_object('area', jsonb_strip_nulls(jsonb_build_object('city', e.area_city, 'region', e.area_region, 'country', e.area_country)))
      FROM public.church_directory_entries e WHERE e.tenant_id = p_tenant AND num_nonnulls(e.area_city, e.area_region, e.area_country) > 0), '{}')
$$;
--> statement-breakpoint
-- Exactly what a ministry listing gives out: public profile fields, the chosen area, and locations only with confirmed public venues (never a street
-- address). The owner's preview and the public card are this one function. Invoker rights, under the directory's read flag.
CREATE FUNCTION public.ministry_directory_projection(p_tenant uuid, p_kind text, p_area jsonb, p_venue boolean) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('ministryId', p.tenant_id, 'kind', p_kind, 'name', n.value #>> '{}', 'area', coalesce(p_area, '{}'),
    'fields', coalesce((SELECT jsonb_object_agg(f.field, f.value) FROM public.ministry_profile_fields f
      WHERE f.tenant_id = p.tenant_id AND f.visibility = 'public' AND f.field IN ('description','website','email','phone','socialLinks','languages')), '{}'),
    'locations', CASE WHEN p_venue THEN coalesce((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'city', l.city, 'region', l.region, 'country', l.country,
        'latitude', CASE WHEN NOT l.pin_check THEN l.latitude END, 'longitude', CASE WHEN NOT l.pin_check THEN l.longitude END) ORDER BY l.is_primary DESC, l.name, l.id)
      FROM public.ministry_locations l WHERE l.tenant_id = p.tenant_id AND l.visibility = 'public'), '[]') ELSE '[]' END)
  FROM public.ministry_profiles p
  JOIN public.ministry_profile_fields n ON n.tenant_id = p.tenant_id AND n.field = 'name' AND n.visibility = 'public'
  WHERE p.tenant_id = p_tenant AND p.published
$$;
REVOKE ALL ON FUNCTION public.ministry_directory_projection(uuid,text,jsonb,boolean) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.ministry_directory_card(p_tenant uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.ministry_directory_projection(e.tenant_id, e.kind, jsonb_strip_nulls(jsonb_build_object('city', e.area_city, 'region', e.area_region, 'country', e.area_country)), e.public_venues_confirmed_at IS NOT NULL)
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
        OR (e.public_venues_confirmed_at IS NOT NULL AND EXISTS (SELECT FROM public.ministry_locations l WHERE l.tenant_id = e.tenant_id AND l.visibility = 'public'
          AND (strpos(lower(l.city), lower(p_place)) > 0 OR strpos(lower(l.region), lower(p_place)) > 0))))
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
-- The owner's listing, now with the area and the public-venue choice, and 'preview': what would become public, writing nothing.
DROP FUNCTION public.church_listing_owner(uuid,text,text,text);
CREATE FUNCTION public.church_listing_owner(p_tenant uuid, p_action text, p_method text, p_evidence text, p_area jsonb DEFAULT NULL, p_venue boolean DEFAULT true) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb; ready boolean; facts jsonb; listing_kind text;
  area jsonb; city text; region text; country text;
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
  facts := public.church_listing_facts(p_tenant) - 'area' || CASE WHEN area <> '{}' THEN jsonb_build_object('area', area) ELSE '{}' END;
  ready := facts->>'name' IS NOT NULL AND EXISTS (SELECT FROM public.ministry_profiles p WHERE p.tenant_id = p_tenant AND p.published);
  PERFORM set_config('app.church_directory_read', '', true);
  IF p_action = 'claim' AND ready THEN
    IF p_method IS NULL THEN PERFORM set_config('app.access_tenant', '', true); RETURN NULL; END IF;
    INSERT INTO public.church_directory_entries AS e (tenant_id, opted_in, claim_method, claim_evidence, public_venues_confirmed_at, submitted_at, kind, area_city, area_region, area_country)
    VALUES (p_tenant, true, p_method, p_evidence, CASE WHEN p_venue THEN now() END, now(), listing_kind, city, region, country)
    ON CONFLICT (tenant_id) DO UPDATE SET opted_in = true, claim_method = excluded.claim_method, claim_evidence = excluded.claim_evidence,
      public_venues_confirmed_at = excluded.public_venues_confirmed_at, submitted_at = excluded.submitted_at,
      kind = excluded.kind, area_city = excluded.area_city, area_region = excluded.area_region, area_country = excluded.area_country,
      -- Coming back after opting out: listed at once only when nothing changed since staff last approved it. Venues newly called public wait for staff.
      verified_at = CASE WHEN e.kind = excluded.kind AND NOT (e.kind <> 'church' AND e.public_venues_confirmed_at IS NULL AND excluded.public_venues_confirmed_at IS NOT NULL)
        AND (e.opted_in OR e.verified_facts = facts) THEN e.verified_at END,
      rejected_reason = CASE WHEN e.suspended_at IS NULL THEN NULL ELSE e.rejected_reason END;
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
      SELECT jsonb_strip_nulls(jsonb_build_object('city', e.area_city, 'region', e.area_region, 'country', e.area_country)), e.public_venues_confirmed_at IS NOT NULL
        INTO area, p_venue FROM public.church_directory_entries e WHERE e.tenant_id = p_tenant;
    END IF;
    result := result || jsonb_build_object('area', coalesce(area, '{}'),
      'public', public.ministry_directory_projection(p_tenant, listing_kind, coalesce(area, '{}'), coalesce(p_venue, false)));
  END IF;
  PERFORM set_config('app.church_directory_read', '', true);
  PERFORM set_config('app.access_tenant', '', true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.church_listing_owner(uuid,text,text,text,jsonb,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.church_listing_owner(uuid,text,text,text,jsonb,boolean) TO harvest_app;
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
      area_city = CASE WHEN excluded.opted_in THEN e.area_city END, area_region = CASE WHEN excluded.opted_in THEN e.area_region END, area_country = CASE WHEN excluded.opted_in THEN e.area_country END;$r$),
    ('public.church_listing_report(uuid,text,text)',
      $a$listed := public.church_directory_card(p_tenant) IS NOT NULL;$a$,
      $r$PERFORM set_config('app.ministry_directory_read', 'on', true);
  listed := public.church_directory_card(p_tenant) IS NOT NULL OR public.ministry_directory_card(p_tenant) IS NOT NULL;
  PERFORM set_config('app.ministry_directory_read', '', true);$r$),
    ('public.platform_church_directory_queue(text,integer)',
      $a$'publicVenues', q.public_venues_confirmed_at IS NOT NULL,$a$,
      $r$'publicVenues', q.public_venues_confirmed_at IS NOT NULL) || CASE WHEN q.kind = 'church' THEN '{}'::jsonb ELSE jsonb_build_object('kind', q.kind,
    'area', jsonb_strip_nulls(jsonb_build_object('city', q.area_city, 'region', q.area_region, 'country', q.area_country))) END || jsonb_build_object($r$)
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
      kind = coalesce(next, 'church') WHERE tenant_id = NEW.tenant_id;
    PERFORM set_config('app.access_tenant', coalesce(prior, ''), true);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.ministry_kind_leaves_directory() FROM PUBLIC;
CREATE TRIGGER ministry_kind_leaves_directory AFTER UPDATE OF audience ON public.workspaces FOR EACH ROW EXECUTE FUNCTION public.ministry_kind_leaves_directory();
--> statement-breakpoint
-- Listings that already exist take their ministry's kind, so a non-church one made before this is no longer read as a church.
DO $$
DECLARE item record; prior text := current_setting('app.access_tenant', true);
BEGIN
  PERFORM set_config('app.church_directory_staff', 'on', true);
  PERFORM set_config('app.closing_exempt', 'on', true);
  FOR item IN SELECT tenant_id FROM public.church_directory_entries LOOP
    PERFORM set_config('app.access_tenant', item.tenant_id::text, true);
    UPDATE public.church_directory_entries SET kind = coalesce(public.ministry_listing_kind(item.tenant_id), 'church') WHERE tenant_id = item.tenant_id;
  END LOOP;
  PERFORM set_config('app.closing_exempt', '', true);
  PERFORM set_config('app.church_directory_staff', '', true);
  PERFORM set_config('app.access_tenant', coalesce(prior, ''), true);
END $$;
