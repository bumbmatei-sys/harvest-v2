CREATE TABLE "church_listing_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"reporter_id" text NOT NULL,
	"kind" text NOT NULL,
	"detail" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "church_listing_report" CHECK ("church_listing_reports"."kind" in ('wrong_details','closed','moved','duplicate','not_a_church','private_place') and char_length("church_listing_reports"."detail") <= 500)
);
--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "claim_method" text;--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "claim_evidence" text;--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "public_venues_confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "rejected_reason" text;--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "suspended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD COLUMN "verified_facts" jsonb;--> statement-breakpoint
ALTER TABLE "church_listing_reports" ADD CONSTRAINT "church_listing_reports_tenant_id_church_directory_entries_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."church_directory_entries"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_listing_reports" ADD CONSTRAINT "church_listing_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "church_listing_report_open" ON "church_listing_reports" USING btree ("tenant_id","reporter_id") WHERE "church_listing_reports"."resolved_at" is null;--> statement-breakpoint
CREATE INDEX "church_listing_report_reporter" ON "church_listing_reports" USING btree ("reporter_id","created_at");--> statement-breakpoint
ALTER TABLE "church_directory_entries" ADD CONSTRAINT "church_listing_claim" CHECK ("church_directory_entries"."claim_method" in ('website','contact','manual') and char_length("church_directory_entries"."claim_evidence") <= 200 and char_length("church_directory_entries"."rejected_reason") <= 500);
--> statement-breakpoint
-- U06-01. A listing shows for 12 months (and 30 days of grace) after Harvest staff verified it or its owner last confirmed the details: every public
-- read of the directory (search, nearby, map, card, follow) and its row policy use the same rule. Rejecting or suspending a
-- listing clears the date, so it leaves every one of them at once.
DO $$
DECLARE item record; original text; patched integer := 0;
BEGIN
  FOR item IN SELECT p.oid FROM pg_catalog.pg_proc p WHERE p.pronamespace = 'public'::regnamespace
      AND strpos(p.prosrc, 'church_directory_entries') > 0 AND strpos(p.prosrc, 'e.verified_at IS NOT NULL') > 0 LOOP
    original := pg_catalog.pg_get_functiondef(item.oid);
    EXECUTE pg_catalog.replace(original, 'e.verified_at IS NOT NULL', 'e.verified_at > now() - interval ''12 months 30 days''');
    patched := patched + 1;
  END LOOP;
  IF patched < 5 THEN RAISE EXCEPTION 'expected the directory functions to patch, found %', patched; END IF;
  -- The referral connection (0222) writes the rule without the alias: an expired receiving church can't be invited either.
  original := pg_catalog.pg_get_functiondef('public.church_referral_connection(uuid,uuid,uuid)'::regprocedure);
  IF strpos(original, 'opted_in AND verified_at IS NOT NULL') = 0 THEN RAISE EXCEPTION 'missing referral anchor'; END IF;
  EXECUTE pg_catalog.replace(original, 'opted_in AND verified_at IS NOT NULL', 'opted_in AND verified_at > now() - interval ''12 months 30 days''');
  ALTER POLICY church_directory_list ON public.church_directory_entries
    USING (current_setting('app.church_directory_read', true) = 'on' AND opted_in AND verified_at > now() - interval '12 months 30 days');
  ALTER TABLE public.church_listing_reports ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.church_listing_reports FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON public.church_listing_reports FROM PUBLIC, harvest_app;
  EXECUTE format($p$CREATE POLICY own_report ON public.church_listing_reports TO %I
    USING (reporter_id = nullif(current_setting('app.user_id', true), ''))
    WITH CHECK (reporter_id = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
  EXECUTE format($p$CREATE POLICY staff_report ON public.church_listing_reports TO %I
    USING (current_setting('app.church_directory_staff', true) = 'on')
    WITH CHECK (current_setting('app.church_directory_staff', true) = 'on')$p$, current_user);
END $$;
--> statement-breakpoint
-- The public name and public addresses: kept as they were when staff last approved the listing, so a later change is checked again.
CREATE FUNCTION public.church_listing_facts(p_tenant uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object(
    'name', (SELECT f.value #>> '{}' FROM public.ministry_profile_fields f WHERE f.tenant_id = p_tenant AND f.field = 'name' AND f.visibility = 'public'),
    'addresses', (SELECT coalesce(jsonb_agg(a.line ORDER BY a.line), '[]') FROM (
      SELECT concat_ws(', ', nullif(l.address1, ''), nullif(l.address2, ''), nullif(l.city, ''), nullif(l.region, ''), nullif(l.postal_code, ''), nullif(l.country, '')) AS line
      FROM public.ministry_locations l WHERE l.tenant_id = p_tenant AND l.visibility = 'public') a))
$$;
--> statement-breakpoint
-- The ministry's own listing: owners and admins read it, only an owner claims or confirms. Null for anyone else.
CREATE FUNCTION public.church_listing_owner(p_tenant uuid, p_action text, p_method text, p_evidence text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb; ready boolean; facts jsonb;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF actor IS NULL OR p_tenant IS NULL OR p_action IS NULL OR p_action NOT IN ('read', 'claim', 'confirm') THEN RETURN NULL; END IF;
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.access_tenant', p_tenant::text, true);
  PERFORM 1 FROM public.workspace_members m
    WHERE m.tenant_id = p_tenant AND m.user_id = actor AND public.access_role(p_tenant, actor, 'settings', m.role_id) = ANY (CASE WHEN p_action = 'read' THEN ARRAY['owner','admin'] ELSE ARRAY['owner'] END) FOR SHARE;
  IF NOT FOUND THEN PERFORM set_config('app.access_tenant', '', true); RETURN NULL; END IF;
  -- Only a published page with a public name can be checked and shown.
  PERFORM set_config('app.church_directory_read', 'on', true);
  facts := public.church_listing_facts(p_tenant);
  ready := facts->>'name' IS NOT NULL AND EXISTS (SELECT FROM public.ministry_profiles p WHERE p.tenant_id = p_tenant AND p.published);
  PERFORM set_config('app.church_directory_read', '', true);
  IF p_action = 'claim' AND ready THEN
    IF p_method IS NULL THEN RETURN NULL; END IF;
    INSERT INTO public.church_directory_entries AS e (tenant_id, opted_in, claim_method, claim_evidence, public_venues_confirmed_at, submitted_at)
    VALUES (p_tenant, true, p_method, p_evidence, now(), now())
    ON CONFLICT (tenant_id) DO UPDATE SET opted_in = true, claim_method = excluded.claim_method, claim_evidence = excluded.claim_evidence,
      public_venues_confirmed_at = excluded.public_venues_confirmed_at, submitted_at = excluded.submitted_at,
      -- Coming back after opting out: listed at once only when nothing changed since staff last approved it.
      verified_at = CASE WHEN e.opted_in OR e.verified_facts = facts THEN e.verified_at END,
      rejected_reason = CASE WHEN e.suspended_at IS NULL THEN NULL ELSE e.rejected_reason END;
  ELSIF p_action = 'confirm' THEN
    UPDATE public.church_directory_entries SET verified_at = now()
      WHERE tenant_id = p_tenant AND opted_in AND verified_at IS NOT NULL AND suspended_at IS NULL;
  END IF;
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
  PERFORM set_config('app.access_tenant', '', true);
  RETURN coalesce(result, jsonb_build_object('optedIn', false, 'state', 'off', 'publicVenues', false, 'published', ready, 'changePending', false));
END $$;
--> statement-breakpoint
-- A signed-in person reports a listed church. One open report each per church (a second one replaces it), ten new ones a day.
CREATE FUNCTION public.church_listing_report(p_tenant uuid, p_kind text, p_detail text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); listed boolean;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF actor IS NULL OR p_tenant IS NULL THEN RETURN 'missing'; END IF;
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.church_directory_read', 'on', true);
  listed := public.church_directory_card(p_tenant) IS NOT NULL;
  PERFORM set_config('app.church_directory_read', '', true);
  IF NOT listed THEN RETURN 'missing'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('church_report:' || actor, 0));
  IF (SELECT count(*) FROM public.church_listing_reports r WHERE r.reporter_id = actor AND r.created_at > now() - interval '1 day') >= 10 THEN
    RETURN 'limit';
  END IF;
  INSERT INTO public.church_listing_reports (tenant_id, reporter_id, kind, detail) VALUES (p_tenant, actor, p_kind, p_detail)
  ON CONFLICT (tenant_id, reporter_id) WHERE resolved_at IS NULL DO UPDATE SET kind = excluded.kind, detail = excluded.detail;
  RETURN 'ok';
END $$;
--> statement-breakpoint
-- Verifying a listing that is not current starts a new 12 months (a current one keeps its date) and lifts a rejection or suspension.
CREATE OR REPLACE FUNCTION public.platform_church_directory_verify(p_tenant uuid, p_verified boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); changed integer;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF public.platform_staff_role(actor) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  IF p_tenant IS NULL OR p_verified IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.church_directory_staff', 'on', true);
  PERFORM set_config('app.church_directory_read', 'on', true);
  UPDATE public.church_directory_entries SET verified_facts = CASE WHEN p_verified THEN public.church_listing_facts(p_tenant) ELSE verified_facts END, verified_at = CASE WHEN p_verified THEN CASE WHEN verified_at > now() - interval '12 months' THEN verified_at ELSE now() END END,
      rejected_reason = CASE WHEN p_verified THEN NULL ELSE rejected_reason END, suspended_at = CASE WHEN p_verified THEN NULL ELSE suspended_at END
    WHERE tenant_id = p_tenant;
  GET DIAGNOSTICS changed = ROW_COUNT;
  PERFORM set_config('app.church_directory_staff', '', true);
  PERFORM set_config('app.church_directory_read', '', true);
  IF changed = 0 THEN RETURN false; END IF;
  PERFORM public.platform_staff_log(actor, CASE WHEN p_verified THEN 'church_directory.verify' ELSE 'church_directory.unverify' END,
    'ministry', p_tenant::text, p_tenant);
  RETURN true;
END $$;
--> statement-breakpoint
-- Reject a claim (the owner can send it again), suspend a listing, or dismiss its open reports.
CREATE FUNCTION public.platform_church_listing_decide(p_tenant uuid, p_action text, p_reason text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); found_one boolean;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF public.platform_staff_role(actor) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  IF p_tenant IS NULL OR p_action IS NULL OR p_action NOT IN ('reject', 'suspend', 'dismiss') THEN RETURN false; END IF;
  IF p_action <> 'dismiss' AND coalesce(btrim(p_reason), '') = '' THEN RETURN false; END IF;
  PERFORM set_config('app.church_directory_staff', 'on', true);
  SELECT true INTO found_one FROM public.church_directory_entries WHERE tenant_id = p_tenant;
  IF found_one THEN
    IF p_action <> 'dismiss' THEN
      UPDATE public.church_directory_entries SET verified_at = NULL, rejected_reason = btrim(p_reason),
        suspended_at = CASE WHEN p_action = 'suspend' THEN now() ELSE suspended_at END WHERE tenant_id = p_tenant;
    END IF;
    UPDATE public.church_listing_reports SET resolved_at = now() WHERE tenant_id = p_tenant AND resolved_at IS NULL;
  END IF;
  PERFORM set_config('app.church_directory_staff', '', true);
  IF found_one IS NOT TRUE THEN RETURN false; END IF;
  PERFORM public.platform_staff_log(actor, 'church_directory.' || p_action, 'ministry', p_tenant::text, p_tenant);
  RETURN true;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_church_directory_queue(p_state text, p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF public.platform_staff_role(actor) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  IF p_state IS NULL OR p_state NOT IN ('pending', 'verified', 'reported', 'suspended') THEN RAISE EXCEPTION 'invalid state' USING ERRCODE = '22023'; END IF;
  PERFORM set_config('app.church_directory_staff', 'on', true);
  PERFORM set_config('app.church_directory_read', 'on', true);
  WITH listings AS MATERIALIZED (
    SELECT e.*, n.value #>> '{}' AS name,
      coalesce(e.verified_facts <> public.church_listing_facts(e.tenant_id)
        AND (e.verified_at IS NOT NULL OR (e.rejected_reason IS NULL AND e.suspended_at IS NULL)), false) AS changed
    FROM public.church_directory_entries e
    JOIN public.ministry_profiles p ON p.tenant_id = e.tenant_id AND p.published
    JOIN public.ministry_profile_fields n ON n.tenant_id = e.tenant_id AND n.field = 'name' AND n.visibility = 'public'
    WHERE e.opted_in
  ), chosen AS (
    SELECT * FROM listings l WHERE CASE p_state
      WHEN 'pending' THEN (l.changed AND l.verified_at IS NOT NULL) OR (l.verified_at IS NULL AND l.rejected_reason IS NULL AND l.suspended_at IS NULL)
      WHEN 'verified' THEN l.verified_at IS NOT NULL
      WHEN 'suspended' THEN l.suspended_at IS NOT NULL
      ELSE EXISTS (SELECT FROM public.church_listing_reports r WHERE r.tenant_id = l.tenant_id AND r.resolved_at IS NULL) END
    ORDER BY l.tenant_id LIMIT greatest(1, least(coalesce(p_limit, 50), 100))
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('ministryId', q.tenant_id, 'name', q.name, 'verifiedAt', q.verified_at,
    'expired', coalesce(q.verified_at <= now() - interval '12 months 30 days', false), 'changed', q.changed, 'suspended', q.suspended_at IS NOT NULL, 'reason', q.rejected_reason,
    'method', q.claim_method, 'evidence', q.claim_evidence, 'publicVenues', q.public_venues_confirmed_at IS NOT NULL,
    'approved', CASE WHEN q.changed THEN q.verified_facts END, 'current', CASE WHEN q.changed THEN public.church_listing_facts(q.tenant_id) END,
    'locations', coalesce((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'address1', l.address1, 'address2', l.address2, 'city', l.city, 'region', l.region, 'postalCode', l.postal_code, 'country', l.country)
      ORDER BY l.is_primary DESC, l.name, l.id) FROM public.ministry_locations l WHERE l.tenant_id = q.tenant_id AND l.visibility = 'public'), '[]'),
    -- Never who reported.
    'reports', coalesce((SELECT jsonb_agg(jsonb_build_object('kind', r.kind, 'detail', r.detail, 'createdAt', r.created_at) ORDER BY r.created_at)
      FROM public.church_listing_reports r WHERE r.tenant_id = q.tenant_id AND r.resolved_at IS NULL), '[]'),
    'duplicates', coalesce((SELECT jsonb_agg(jsonb_build_object('ministryId', o.tenant_id, 'name', o.name) ORDER BY o.tenant_id)
      FROM listings o WHERE o.tenant_id <> q.tenant_id AND lower(o.name) = lower(q.name) AND EXISTS (
        SELECT FROM public.ministry_locations a JOIN public.ministry_locations b ON lower(a.city) = lower(b.city) AND a.country = b.country
        WHERE a.tenant_id = q.tenant_id AND b.tenant_id = o.tenant_id AND a.visibility = 'public' AND b.visibility = 'public')), '[]'))
    ORDER BY q.tenant_id), '[]')
  INTO result FROM chosen q;
  PERFORM set_config('app.church_directory_staff', '', true);
  PERFORM set_config('app.church_directory_read', '', true);
  PERFORM public.platform_staff_log(actor, 'church_directory.queue', 'queue', p_state, NULL);
  RETURN result;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.church_listing_owner(uuid,text,text,text), public.church_listing_report(uuid,text,text),
  public.platform_church_listing_decide(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.church_listing_owner(uuid,text,text,text), public.church_listing_report(uuid,text,text),
  public.platform_church_listing_decide(uuid,text,text) TO harvest_app;
--> statement-breakpoint
-- A person's reports are in their data export and leave with their account.
DO $$
DECLARE definition text; patched text;
BEGIN
  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'personalPins',$p$, $p$SELECT 'churchReports', coalesce(jsonb_agg(to_jsonb(r) - 'reporter_id'),'[]') FROM public.church_listing_reports r WHERE r.reporter_id = actor
    UNION ALL SELECT 'personalPins',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing church report export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $p$DELETE FROM public.church_listing_reports WHERE reporter_id = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing church report deletion anchor'; END IF;
  EXECUTE patched;
END $$;
--> statement-breakpoint
-- A report that waited for an account deletion is not written back (the guard of 0282).
SELECT public.account_guard_table('public.church_listing_reports', 'reporter_id');
