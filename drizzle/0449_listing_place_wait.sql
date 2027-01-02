-- A listed ministry that confirms one more place stays listed with what staff approved; only the new place waits. Every condition a public read needs
-- (ministry open, listed, approved, place still public) stands in the function itself, so it holds whether or not the database owner obeys row rules.
-- Two things with it: staff approve only what they saw, and an owner is told which place has to be confirmed again.
--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "approved_marks" text[];
--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "places_to_confirm" uuid[];
--> statement-breakpoint
-- Places confirmed on a listing that is current were approved with it.
DO $$
DECLARE item record; prior text := current_setting('app.access_tenant', true);
BEGIN
  PERFORM set_config('app.church_directory_staff', 'on', true);
  FOR item IN SELECT tenant_id FROM public.church_directory_entries WHERE kind <> 'church' AND verified_at IS NOT NULL AND venue_marks IS NOT NULL LOOP
    PERFORM set_config('app.access_tenant', item.tenant_id::text, true);
    UPDATE public.church_directory_entries SET approved_marks = venue_marks WHERE tenant_id = item.tenant_id;
  END LOOP;
  PERFORM set_config('app.church_directory_staff', '', true);
  PERFORM set_config('app.access_tenant', coalesce(prior, ''), true);
END $$;
--> statement-breakpoint
-- Confirmed by the owner and approved by staff.
CREATE FUNCTION public.ministry_shown_marks(p_venue text[], p_approved text[]) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT array_agg(x) FROM unnest(p_venue) x WHERE x = ANY (p_approved)), '{}')
$$;
REVOKE ALL ON FUNCTION public.ministry_shown_marks(text[],text[]) FROM PUBLIC;
--> statement-breakpoint
-- What staff saw of one listing, as one value: its facts and the confirmed places.
CREATE FUNCTION public.church_listing_seen(p_facts jsonb, p_marks text[]) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT md5(coalesce(p_facts::text, '') || coalesce((SELECT array_agg(x ORDER BY x) FROM unnest(p_marks) x)::text, ''))
$$;
REVOKE ALL ON FUNCTION public.church_listing_seen(jsonb,text[]) FROM PUBLIC;
--> statement-breakpoint
-- One replacement each, and the step fails if a function is not as expected. Church reads also say "church" themselves, not only through row rules.
DO $$
DECLARE definition text; patched text; pair text[];
BEGIN
  FOR pair IN SELECT ARRAY[v.signature, v.anchor, v.replacement] FROM (VALUES
    -- A confirmed place staff have not approved is a change to check, also when its address line reads like one already approved.
    ('public.platform_church_directory_queue(text,integer)',
      $a$OR (e.rejected_reason IS NULL AND e.suspended_at IS NULL)), false) AS changed$a$,
      $r$OR (e.rejected_reason IS NULL AND e.suspended_at IS NULL)), false)
        OR (e.kind <> 'church' AND e.verified_at IS NOT NULL AND NOT coalesce(e.venue_marks, '{}') <@ coalesce(e.approved_marks, '{}')) AS changed$r$),
    ('public.platform_home_counts()',
      $a$coalesce(e.verified_facts <> public.church_listing_facts(e.tenant_id), false)$a$,
      $r$coalesce(e.verified_facts <> public.church_listing_facts(e.tenant_id), false) OR (e.kind <> 'church' AND NOT coalesce(e.venue_marks, '{}') <@ coalesce(e.approved_marks, '{}'))$r$),
    ('public.church_listing_owner(uuid,text,text,text,jsonb,boolean,uuid[])',
      $a$'changePending', e.verified_at IS NOT NULL AND e.verified_facts IS NOT NULL AND e.verified_facts <> facts,$a$,
      $r$'changePending', e.verified_at IS NOT NULL AND ((e.verified_facts IS NOT NULL AND e.verified_facts <> facts)
        OR (e.kind <> 'church' AND NOT coalesce(e.venue_marks, '{}') <@ coalesce(e.approved_marks, '{}'))),$r$),
    ('public.church_directory_card(uuid)', $a$e.opted_in AND e.verified_at$a$, $r$e.kind = 'church' AND e.opted_in AND e.verified_at$r$),
    ('public.church_directory_search(text,text,uuid)', $a$e.opted_in AND e.verified_at$a$, $r$e.kind = 'church' AND e.opted_in AND e.verified_at$r$),
    ('public.church_directory_nearby(double precision,double precision,double precision,double precision,double precision,double precision,double precision,text,double precision,uuid,text,integer,text,jsonb)',
      $a$e.opted_in AND e.verified_at$a$, $r$e.kind = 'church' AND e.opted_in AND e.verified_at$r$),
    ('public.church_directory_map(double precision,double precision,double precision,double precision,text,text,integer,text,jsonb)',
      $a$e.opted_in AND e.verified_at$a$, $r$e.kind = 'church' AND e.opted_in AND e.verified_at$r$),
    ('public.church_referral_destinations(uuid,uuid)', $a$e.opted_in AND e.verified_at$a$, $r$e.kind = 'church' AND e.opted_in AND e.verified_at$r$),
    ('public.church_referral_connection(uuid,uuid,uuid)', $a$AND opted_in AND verified_at$a$, $r$AND kind = 'church' AND opted_in AND verified_at$r$),
    ('public.platform_church_directory_queue(text,integer)', $a$'method', q.claim_method,$a$,
      $r$'seen', public.church_listing_seen(public.church_listing_facts(q.tenant_id), q.venue_marks), 'method', q.claim_method,$r$),
    ('public.church_listing_owner(uuid,text,text,text,jsonb,boolean,uuid[])',
      $a$marks text[]; before public.church_directory_entries;$a$, $r$marks text[]; before public.church_directory_entries; confirmed text[]; approved text[];$r$),
    ('public.church_listing_owner(uuid,text,text,text,jsonb,boolean,uuid[])',
      $a$verified_at = CASE WHEN e.kind = excluded.kind AND (excluded.venue_marks IS NULL OR excluded.venue_marks <@ coalesce(e.venue_marks, '{}'))
        AND$a$,
      $r$places_to_confirm = NULL, approved_marks = public.ministry_shown_marks(e.approved_marks, excluded.venue_marks),
      verified_at = CASE WHEN e.kind = excluded.kind AND$r$),
    ('public.church_listing_owner(uuid,text,text,text,jsonb,boolean,uuid[])',
      $a$INTO area, marks FROM public.church_directory_entries e WHERE e.tenant_id = p_tenant;$a$,
      $r$INTO area, marks FROM public.church_directory_entries e WHERE e.tenant_id = p_tenant;
      confirmed := marks;
      -- A current listing gives out what staff approved; the rest of what is confirmed is still waiting.
      SELECT CASE WHEN e.verified_at IS NULL THEN marks ELSE public.ministry_shown_marks(e.venue_marks, e.approved_marks) END,
          CASE WHEN e.verified_at IS NULL THEN NULL ELSE coalesce(e.approved_marks, '{}') END
        INTO marks, approved FROM public.church_directory_entries e WHERE e.tenant_id = p_tenant;$r$),
    ('public.church_listing_owner(uuid,text,text,text,jsonb,boolean,uuid[])',
      $a$'shown', coalesce(public.ministry_place_mark(l) = ANY (marks), false))$a$,
      $r$'shown', coalesce(public.ministry_place_mark(l) = ANY (coalesce(confirmed, marks)), false),
          'waiting', coalesce(public.ministry_place_mark(l) = ANY (coalesce(confirmed, marks)) AND NOT public.ministry_place_mark(l) = ANY (approved), false),
          'again', coalesce(NOT public.ministry_place_mark(l) = ANY (coalesce(confirmed, marks))
            AND l.id = ANY ((SELECT e.places_to_confirm FROM public.church_directory_entries e WHERE e.tenant_id = p_tenant)::uuid[]), false))$r$),
    -- A confirmed place that stays public but moved or reads differently is named to the owner.
    ('public.ministry_place_taken_back()', $a$UPDATE public.church_directory_entries SET venue_marks = kept,$a$,
      $r$IF TG_OP = 'UPDATE' THEN
      IF NEW.visibility = 'public' AND public.ministry_place_mark(OLD) = ANY (entry.venue_marks) AND public.ministry_place_mark(NEW) <> public.ministry_place_mark(OLD) THEN
        UPDATE public.church_directory_entries SET places_to_confirm = array_append(array_remove(coalesce(places_to_confirm, '{}'), NEW.id), NEW.id) WHERE tenant_id = OLD.tenant_id;
      END IF;
    END IF;
    UPDATE public.church_directory_entries SET venue_marks = kept, approved_marks = public.ministry_shown_marks(approved_marks, kept),$r$),
    ('public.church_directory_opt_in(uuid,boolean)', $a$venue_marks = CASE WHEN excluded.opted_in THEN e.venue_marks END,$a$,
      $r$venue_marks = CASE WHEN excluded.opted_in THEN e.venue_marks END, approved_marks = CASE WHEN excluded.opted_in THEN e.approved_marks END,
      places_to_confirm = CASE WHEN excluded.opted_in THEN e.places_to_confirm END,$r$),
    ('public.ministry_kind_leaves_directory()', $a$venue_marks = NULL,$a$, $r$venue_marks = NULL, approved_marks = NULL, places_to_confirm = NULL,$r$),
    ('public.unlisted_leaves_directory()', $a$venue_marks = NULL,$a$, $r$venue_marks = NULL, approved_marks = NULL, places_to_confirm = NULL,$r$)
  ) AS v(signature, anchor, replacement) LOOP
    definition := pg_get_functiondef(pair[1]::regprocedure);
    patched := replace(definition, pair[2], pair[3]);
    IF definition = patched THEN RAISE EXCEPTION 'listing place wait: missing anchor in %', pair[1]; END IF;
    EXECUTE patched;
  END LOOP;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.ministry_directory_card(p_tenant uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.ministry_directory_projection(e.tenant_id, e.kind, jsonb_strip_nulls(jsonb_build_object('city', e.area_city, 'region', e.area_region, 'country', e.area_country)),
    public.ministry_shown_marks(e.venue_marks, e.approved_marks))
  FROM public.church_directory_entries e
  WHERE e.tenant_id = p_tenant AND e.kind <> 'church' AND e.opted_in AND e.verified_at > now() - interval '12 months 30 days'
    AND NOT public.ministry_closing(e.tenant_id)
$$;
--> statement-breakpoint
-- The search matches a venue's city only once the place is shown, and answers with no closing ministry.
DO $$
DECLARE definition text; patched text; pair text[];
BEGIN
  FOR pair IN SELECT ARRAY[v.anchor, v.replacement] FROM (VALUES
    ($a$public.ministry_place_mark(l) = ANY (e.venue_marks)$a$, $r$public.ministry_place_mark(l) = ANY (public.ministry_shown_marks(e.venue_marks, e.approved_marks))$r$),
    ($a$WHERE e.kind <> 'church' AND e.opted_in$a$, $r$WHERE e.kind <> 'church' AND NOT public.ministry_closing(e.tenant_id) AND e.opted_in$r$)
  ) AS v(anchor, replacement) LOOP
    definition := pg_get_functiondef('public.ministry_directory_search(text,text,text,uuid)'::regprocedure);
    patched := replace(definition, pair[1], pair[2]);
    IF definition = patched THEN RAISE EXCEPTION 'listing place wait: missing search anchor'; END IF;
    EXECUTE patched;
  END LOOP;
END $$;

--> statement-breakpoint
-- Staff approve what they saw. The listing is held while it is compared, and exactly the facts compared are the ones recorded.
DROP FUNCTION public.platform_church_directory_verify(uuid,boolean);
CREATE FUNCTION public.platform_church_directory_verify(p_tenant uuid, p_verified boolean, p_seen text DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); marks text[]; facts jsonb;
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF p_tenant IS NULL OR p_verified IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.church_directory_staff', 'on', true);
  PERFORM set_config('app.church_directory_read', 'on', true);
  SELECT e.venue_marks INTO marks FROM public.church_directory_entries e WHERE e.tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM set_config('app.church_directory_staff', '', true);
    PERFORM set_config('app.church_directory_read', '', true);
    RETURN false;
  END IF;
  facts := public.church_listing_facts(p_tenant);
  IF p_verified AND p_seen IS NOT NULL AND p_seen <> public.church_listing_seen(facts, marks) THEN
    RAISE EXCEPTION 'listing changed' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.church_directory_entries SET verified_facts = CASE WHEN p_verified THEN facts ELSE verified_facts END,
      approved_marks = CASE WHEN p_verified THEN venue_marks ELSE approved_marks END,
      verified_at = CASE WHEN p_verified THEN CASE WHEN verified_at > now() - interval '12 months' THEN verified_at ELSE now() END END,
      rejected_reason = CASE WHEN p_verified THEN NULL ELSE rejected_reason END, suspended_at = CASE WHEN p_verified THEN NULL ELSE suspended_at END
    WHERE tenant_id = p_tenant;
  PERFORM set_config('app.church_directory_staff', '', true);
  PERFORM set_config('app.church_directory_read', '', true);
  PERFORM public.platform_staff_log(actor, CASE WHEN p_verified THEN 'church_directory.verify' ELSE 'church_directory.unverify' END,
    'ministry', p_tenant::text, p_tenant);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.platform_church_directory_verify(uuid,boolean,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.platform_church_directory_verify(uuid,boolean,text) TO harvest_app;
