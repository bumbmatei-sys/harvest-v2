CREATE TABLE "minister_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"minister_id" uuid NOT NULL,
	"reporter_id" text NOT NULL,
	"reason" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "minister_report_shape" CHECK ("minister_reports"."reason" in ('impersonation','false_information','inappropriate','safety','other') and char_length("minister_reports"."note") <= 500)
);
--> statement-breakpoint
CREATE TABLE "minister_shortlists" (
	"tenant_id" uuid NOT NULL,
	"minister_id" uuid NOT NULL,
	"added_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "minister_shortlists_tenant_id_minister_id_pk" PRIMARY KEY("tenant_id","minister_id")
);
--> statement-breakpoint
ALTER TABLE "minister_reports" ADD CONSTRAINT "minister_reports_minister_id_minister_profiles_id_fk" FOREIGN KEY ("minister_id") REFERENCES "public"."minister_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "minister_reports" ADD CONSTRAINT "minister_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "minister_shortlists" ADD CONSTRAINT "minister_shortlists_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "minister_shortlists" ADD CONSTRAINT "minister_shortlists_minister_id_minister_profiles_id_fk" FOREIGN KEY ("minister_id") REFERENCES "public"."minister_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "minister_shortlists" ADD CONSTRAINT "minister_shortlists_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "minister_reports_one_open" ON "minister_reports" USING btree ("reporter_id","minister_id") WHERE "minister_reports"."resolved_at" is null;--> statement-breakpoint
CREATE INDEX "minister_shortlists_minister" ON "minister_shortlists" USING btree ("minister_id");
--> statement-breakpoint
ALTER TABLE "minister_profiles" ADD COLUMN "denomination" text;--> statement-breakpoint
ALTER TABLE "minister_profiles" ADD COLUMN "denomination_other" text;--> statement-breakpoint
ALTER TABLE "minister_profiles" ADD CONSTRAINT "minister_profile_denomination" CHECK (coalesce("minister_profiles"."denomination" in ('Non-denominational','Baptist','Pentecostal','Charismatic','Evangelical','Methodist','Presbyterian','Lutheran','Anglican','Reformed','Adventist','Orthodox','Catholic','Other'), true) and ("minister_profiles"."denomination_other" is null or (coalesce("minister_profiles"."denomination", '') = 'Other' and char_length("minister_profiles"."denomination_other") <= 60)));--> statement-breakpoint
GRANT INSERT (denomination, denomination_other), UPDATE (denomination, denomination_other) ON public.minister_profiles TO harvest_app;
--> statement-breakpoint
-- The ministers directory (U06). Profiles stay owner-only for the app role; every read here goes through a definer that decides who is
-- looking: anyone sees public profiles; "churches only" profiles are seen only by a member with People access of a church that Harvest
-- staff verified in the church directory. Hidden, paused and taken-down profiles never appear. Nothing returns a user id or contact detail.
DO $$
DECLARE item record; original text; patched text; anchor text := '''app.community_stats_write''';
  replacement text := anchor || ',''app.minister_directory_read'',''app.minister_directory_staff''';
BEGIN
  FOR item IN SELECT unnest(ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()']) AS signature LOOP
    original := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(original, anchor, replacement);
    IF pg_catalog.length(patched) - pg_catalog.length(original) <> pg_catalog.length(replacement) - pg_catalog.length(anchor) THEN
      RAISE EXCEPTION 'Expected one reset insertion point in %', item.signature;
    END IF;
    EXECUTE patched;
  END LOOP;
END $$;
--> statement-breakpoint
DO $$
DECLARE relation text; definition text; patched text;
  reading constant text := $r$current_setting('app.minister_directory_read', true) = 'on'$r$;
  staffing constant text := $r$current_setting('app.minister_directory_staff', true) = 'on'$r$;
  actor constant text := $a$nullif(current_setting('app.user_id', true), '')$a$;
  -- The account deletion's own token, as the other erase policies test it (0136): 'app.account_erase' holds a random token, never 'on'.
  live constant text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$;
BEGIN
  FOREACH relation IN ARRAY ARRAY['minister_shortlists', 'minister_reports'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', relation);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, harvest_app', relation);
  END LOOP;
  EXECUTE format('CREATE POLICY directory_read ON public.minister_profiles FOR SELECT TO %I USING (%s AND visibility <> ''hidden'' AND NOT paused AND suspended_at IS NULL AND adult_confirmed_at IS NOT NULL)', current_user, reading);
  EXECUTE format('CREATE POLICY directory_photo ON public.user_profiles FOR SELECT TO %I USING (%s AND EXISTS (SELECT FROM public.minister_profiles m WHERE m.user_id = user_profiles.user_id AND m.show_photo AND m.visibility <> ''hidden'' AND NOT m.paused AND m.suspended_at IS NULL))', current_user, reading);
  -- Staff see and take down any profile that was listed, whatever its state now.
  EXECUTE format('CREATE POLICY directory_staff_read ON public.minister_profiles FOR SELECT TO %I USING (%s)', current_user, staffing);
  EXECUTE format('CREATE POLICY directory_staff_update ON public.minister_profiles FOR UPDATE TO %I USING (%s) WITH CHECK (%s)', current_user, staffing, staffing);
  EXECUTE format('CREATE POLICY directory_member ON public.workspace_members FOR SELECT TO %I USING (%s AND user_id = %s)', current_user, reading, actor);
  EXECUTE format('CREATE POLICY directory_church ON public.church_directory_entries FOR SELECT TO %I USING (%s AND tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', current_user, reading);
  EXECUTE format('CREATE POLICY directory_workspace ON public.workspaces FOR SELECT TO %I USING (%s AND tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', current_user, reading);
  EXECUTE format('CREATE POLICY directory_profile ON public.ministry_profiles FOR SELECT TO %I USING (%s AND published AND tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', current_user, reading);
  EXECUTE format('CREATE POLICY directory_name ON public.ministry_profile_fields FOR SELECT TO %I USING (%s AND visibility = ''public'' AND tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', current_user, reading);
  EXECUTE format('CREATE POLICY shortlist_owner ON public.minister_shortlists TO %I USING (%s) WITH CHECK (%s)', current_user, reading, reading);
  -- Deletion detaches the person from what they shortlisted; the entry stays the ministry's. The detached row is visible to the same token only.
  EXECUTE format('CREATE POLICY shortlist_erase ON public.minister_shortlists TO %I USING (%s AND (added_by = %s OR added_by IS NULL)) WITH CHECK (%s AND added_by IS NULL)',
    current_user, live, actor, live);
  EXECUTE format('CREATE POLICY report_reader ON public.minister_reports TO %I USING (%s OR %s OR reporter_id = %s) WITH CHECK (%s OR %s)', current_user, reading, staffing, actor, reading, staffing);
  EXECUTE format($p$CREATE POLICY report_retention ON public.minister_reports TO %I
    USING (session_user = 'harvest_worker' AND current_setting('app.retention_jobs', true) = 'on') WITH CHECK (false)$p$, current_user);

  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'ministerProfile',$p$, $p$SELECT 'ministerReports', coalesce(jsonb_agg(to_jsonb(r) - ARRAY['reporter_id','id']),'[]') FROM public.minister_reports r WHERE r.reporter_id = actor
    UNION ALL SELECT 'ministerProfile',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing minister reports export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := replace(definition, 'DELETE FROM public.minister_profiles WHERE user_id = actor;', $p$DELETE FROM public.minister_reports WHERE reporter_id = actor;
  UPDATE public.minister_shortlists SET added_by = NULL WHERE added_by = actor;
  DELETE FROM public.minister_profiles WHERE user_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing minister reports deletion anchor'; END IF;
  EXECUTE patched;
END $$;
--> statement-breakpoint
-- A profile with a report staff have not decided is emptied and hidden instead of deleted (as a taken-down one is), so deleting and listing
-- again does not clear the reports. The function answers only about the caller's own profile.
CREATE FUNCTION public.minister_report_open(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior text := current_setting('app.minister_directory_staff', true); found_one boolean;
BEGIN
  PERFORM set_config('app.minister_directory_staff', 'on', true);
  found_one := EXISTS (SELECT FROM public.minister_profiles m JOIN public.minister_reports r ON r.minister_id = m.id
    WHERE m.id = p_id AND m.user_id = actor AND r.resolved_at IS NULL);
  PERFORM set_config('app.minister_directory_staff', coalesce(prior, ''), true);
  RETURN found_one;
END $$;
REVOKE ALL ON FUNCTION public.minister_report_open(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.minister_report_open(uuid) TO harvest_app;
DROP POLICY keep_takedown ON public.minister_profiles;
CREATE POLICY keep_takedown ON public.minister_profiles AS RESTRICTIVE FOR DELETE TO harvest_app USING (suspended_at IS NULL AND NOT public.minister_report_open(id));
--> statement-breakpoint
-- What one viewer may see of one profile, or null. Invoker rights: only callable from the definers below, which set the read flag.
CREATE FUNCTION public.minister_card(p_id uuid, p_church boolean) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('id', m.id, 'displayName', m.display_name, 'roles', to_jsonb(m.roles), 'skills', to_jsonb(m.skills), 'languages', to_jsonb(m.languages),
    'about', m.about, 'experience', m.experience, 'country', m.country, 'region', m.region, 'denomination', m.denomination, 'denominationOther', m.denomination_other, 'travel', m.travel, 'online', m.online, 'terms', to_jsonb(m.terms),
    -- A date that has passed is no longer a claim about today.
    'availability', CASE WHEN m.availability = 'not_accepting' THEN 'not_accepting' WHEN m.available_until >= current_date THEN m.availability END,
    'availableUntil', CASE WHEN m.availability <> 'not_accepting' AND m.available_until >= current_date THEN m.available_until END,
    'hasPhoto', m.show_photo)
  FROM public.minister_profiles m
  WHERE m.id = p_id AND NOT m.paused AND m.suspended_at IS NULL AND m.adult_confirmed_at IS NOT NULL
    AND (m.visibility = 'public' OR (p_church AND m.visibility = 'churches'))
$$;
REVOKE ALL ON FUNCTION public.minister_card(uuid, boolean) FROM PUBLIC;
--> statement-breakpoint
-- Who is looking, for one call. Returns null when the person asked for a ministry they may not act for; otherwise whether
-- "churches only" profiles are theirs to see. Leaves the read flag on for the caller, which turns it off before returning.
CREATE FUNCTION public.minister_viewer(p_tenant uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); may boolean;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.user_id', coalesce(actor, ''), true);
  PERFORM set_config('app.minister_directory_read', 'on', true);
  IF p_tenant IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  SELECT public.access_role(p_tenant, actor, 'crm', m.role_id) IN ('owner', 'admin', 'member', 'viewer') INTO may
    FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor;
  IF may IS DISTINCT FROM true THEN RETURN NULL; END IF;
  -- Verified AND listed now: opted in, staff verified, published, with a public name. Any other workspace calling itself a church is not one.
  RETURN EXISTS (SELECT FROM public.church_directory_entries e JOIN public.workspaces w ON w.tenant_id = e.tenant_id
    JOIN public.ministry_profiles p ON p.tenant_id = e.tenant_id AND p.published
    JOIN public.ministry_profile_fields n ON n.tenant_id = e.tenant_id AND n.field = 'name' AND n.visibility = 'public'
    WHERE e.tenant_id = p_tenant AND e.opted_in AND e.verified_at IS NOT NULL AND w.audience = 'church');
END $$;
REVOKE ALL ON FUNCTION public.minister_viewer(uuid) FROM PUBLIC;
--> statement-breakpoint
-- Search, ordered by name and never ranked. p_tenant null is the public directory. p_shortlisted limits to that ministry's shortlist.
-- At most 21 cards come back, each with whether the ministry shortlisted it.
CREATE FUNCTION public.minister_search(p_tenant uuid, p_filters jsonb, p_after_name text, p_after uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE church boolean; result jsonb;
BEGIN
  church := public.minister_viewer(p_tenant);
  IF church IS NULL THEN PERFORM set_config('app.minister_directory_read', '', true); RETURN NULL; END IF;
  SELECT coalesce(jsonb_agg(public.minister_card(q.id, church) || jsonb_build_object('shortlisted', q.shortlisted) ORDER BY q.key, q.id), '[]')
  INTO result FROM (
    SELECT m.id, lower(m.display_name) AS key,
      EXISTS (SELECT FROM public.minister_shortlists s WHERE s.tenant_id = p_tenant AND s.minister_id = m.id) AS shortlisted
    FROM public.minister_profiles m
    WHERE NOT m.paused AND m.suspended_at IS NULL AND m.adult_confirmed_at IS NOT NULL
      AND (m.visibility = 'public' OR (church AND m.visibility = 'churches'))
      AND (p_after IS NULL OR (lower(m.display_name), m.id) > (lower(p_after_name), p_after))
      AND (p_filters->>'name' IS NULL OR strpos(lower(m.display_name), lower(p_filters->>'name')) > 0)
      AND (p_filters->>'role' IS NULL OR p_filters->>'role' = ANY (m.roles))
      AND (p_filters->>'skill' IS NULL OR EXISTS (SELECT FROM unnest(m.skills) k WHERE strpos(lower(k), lower(p_filters->>'skill')) > 0))
      AND (p_filters->>'language' IS NULL OR p_filters->>'language' = ANY (m.languages))
      AND (p_filters->>'country' IS NULL OR m.country = p_filters->>'country')
      AND (p_filters->>'region' IS NULL OR strpos(lower(coalesce(m.region, '')), lower(p_filters->>'region')) > 0)
      AND (p_filters->>'denomination' IS NULL OR m.denomination = p_filters->>'denomination')
      AND (p_filters->'travel' IS DISTINCT FROM 'true'::jsonb OR m.travel)
      AND (p_filters->'online' IS DISTINCT FROM 'true'::jsonb OR m.online)
      AND (p_filters->'available' IS DISTINCT FROM 'true'::jsonb OR (m.availability <> 'not_accepting' AND m.available_until >= current_date))
      AND (p_filters->'shortlisted' IS DISTINCT FROM 'true'::jsonb
        OR EXISTS (SELECT FROM public.minister_shortlists s WHERE s.tenant_id = p_tenant AND s.minister_id = m.id))
    ORDER BY key, m.id LIMIT 21
  ) q;
  PERFORM set_config('app.minister_directory_read', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.minister_get(p_tenant uuid, p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE church boolean; result jsonb;
BEGIN
  church := public.minister_viewer(p_tenant);
  IF church IS NOT NULL THEN
    result := public.minister_card(p_id, church);
    IF result IS NOT NULL THEN
      result := result || jsonb_build_object('shortlisted', EXISTS (SELECT FROM public.minister_shortlists s WHERE s.tenant_id = p_tenant AND s.minister_id = p_id));
    END IF;
  END IF;
  PERFORM set_config('app.minister_directory_read', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.minister_photo(p_tenant uuid, p_id uuid) RETURNS TABLE(photo bytea, mime text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE church boolean;
BEGIN
  church := public.minister_viewer(p_tenant);
  IF church IS NOT NULL AND public.minister_card(p_id, church) IS NOT NULL THEN
    RETURN QUERY SELECT u.photo, u.photo_mime FROM public.minister_profiles m JOIN public.user_profiles u ON u.user_id = m.user_id
      WHERE m.id = p_id AND m.show_photo AND u.photo IS NOT NULL;
  END IF;
  PERFORM set_config('app.minister_directory_read', '', true);
END $$;
--> statement-breakpoint
-- A ministry's private shortlist. Adding needs a profile the ministry can see; removing always works.
CREATE FUNCTION public.minister_shortlist_set(p_tenant uuid, p_id uuid, p_on boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE church boolean; actor text := nullif(current_setting('app.user_id', true), ''); done boolean := false;
BEGIN
  IF p_tenant IS NULL OR p_id IS NULL OR p_on IS NULL THEN RETURN false; END IF;
  church := public.minister_viewer(p_tenant);
  -- Changing the shortlist needs more than looking at it: a viewer role may not.
  IF church IS NOT NULL AND EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor
      AND public.access_role(p_tenant, actor, 'crm', m.role_id) IN ('owner', 'admin', 'member')) THEN
    IF NOT p_on THEN
      DELETE FROM public.minister_shortlists WHERE tenant_id = p_tenant AND minister_id = p_id;
      done := true;
    ELSIF public.minister_card(p_id, church) IS NOT NULL THEN
      INSERT INTO public.minister_shortlists (tenant_id, minister_id, added_by) VALUES (p_tenant, p_id, actor) ON CONFLICT DO NOTHING;
      done := true;
    END IF;
  END IF;
  PERFORM set_config('app.minister_directory_read', '', true);
  RETURN done;
END $$;
--> statement-breakpoint
-- One open report per person and profile; at most 20 reports a day from one person.
CREATE FUNCTION public.minister_report(p_tenant uuid, p_id uuid, p_reason text, p_note text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE church boolean; actor text := nullif(current_setting('app.user_id', true), ''); outcome text := 'missing';
BEGIN
  -- The account row first, the one account deletion holds (0272): a report that waited for the deletion must not be written back.
  IF actor IS NULL OR NOT public.account_lock_present(actor) THEN RETURN outcome; END IF;
  church := public.minister_viewer(p_tenant);
  IF church IS NOT NULL AND public.minister_card(p_id, church) IS NOT NULL THEN
    IF (SELECT count(*) FROM public.minister_reports r WHERE r.reporter_id = actor AND r.created_at > now() - interval '1 day') >= 20 THEN
      outcome := 'limited';
    ELSE
      INSERT INTO public.minister_reports (minister_id, reporter_id, reason, note) VALUES (p_id, actor, p_reason, left(coalesce(p_note, ''), 500))
        ON CONFLICT (reporter_id, minister_id) WHERE resolved_at IS NULL DO NOTHING;
      outcome := 'reported';
    END IF;
  END IF;
  PERFORM set_config('app.minister_directory_read', '', true);
  RETURN outcome;
END $$;
--> statement-breakpoint
-- Harvest staff admins: open reports with the profile's public-facing fields, and takedown or restore. Both are audited.
CREATE FUNCTION public.platform_minister_reports() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF public.platform_staff_role(actor) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.minister_directory_staff', 'on', true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'ministerId', r.minister_id, 'reason', r.reason, 'note', r.note, 'createdAt', r.created_at,
    'displayName', m.display_name, 'about', m.about, 'experience', m.experience, 'skills', to_jsonb(m.skills), 'denominationOther', m.denomination_other, 'suspended', m.suspended_at IS NOT NULL)
    ORDER BY r.created_at, r.id), '[]')
  INTO result FROM (SELECT * FROM public.minister_reports WHERE resolved_at IS NULL ORDER BY created_at, id LIMIT 100) r
    JOIN public.minister_profiles m ON m.id = r.minister_id;
  PERFORM set_config('app.minister_directory_staff', '', true);
  PERFORM public.platform_staff_log(actor, 'minister_directory.reports', 'queue', 'open', NULL);
  RETURN result;
END $$;
--> statement-breakpoint
-- Deciding resolves every open report of that profile; suspended true removes it from the directory until staff restore it.
CREATE FUNCTION public.platform_minister_decide(p_id uuid, p_suspended boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); changed integer;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF public.platform_staff_role(actor) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  IF p_id IS NULL OR p_suspended IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.minister_directory_staff', 'on', true);
  UPDATE public.minister_profiles SET suspended_at = CASE WHEN p_suspended THEN coalesce(suspended_at, now()) END WHERE id = p_id;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed > 0 THEN UPDATE public.minister_reports SET resolved_at = now() WHERE minister_id = p_id AND resolved_at IS NULL; END IF;
  PERFORM set_config('app.minister_directory_staff', '', true);
  IF changed = 0 THEN RETURN false; END IF;
  PERFORM public.platform_staff_log(actor, CASE WHEN p_suspended THEN 'minister_directory.suspend' ELSE 'minister_directory.restore' END, 'minister', p_id::text, NULL);
  RETURN true;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.minister_search(uuid, jsonb, text, uuid), public.minister_get(uuid, uuid), public.minister_photo(uuid, uuid),
  public.minister_shortlist_set(uuid, uuid, boolean), public.minister_report(uuid, uuid, text, text), public.platform_minister_reports(),
  public.platform_minister_decide(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.minister_search(uuid, jsonb, text, uuid), public.minister_get(uuid, uuid), public.minister_photo(uuid, uuid),
  public.minister_shortlist_set(uuid, uuid, boolean), public.minister_report(uuid, uuid, text, text), public.platform_minister_reports(),
  public.platform_minister_decide(uuid, boolean) TO harvest_app;
--> statement-breakpoint
-- Resolved reports are removed after 180 days by the existing retention worker.
DO $$
DECLARE
  prior text := current_setting('app.retention_jobs', true);
  definition text := pg_get_functiondef('public.retention_rule_batch(text,integer)'::regprocedure);
  anchor constant text := $anchor$WHEN 'retention_run_logs' THEN$anchor$;
  addition constant text := $sql$WHEN 'minister_reports' THEN
    WITH candidates AS (
      SELECT id FROM public.minister_reports WHERE resolved_at <= now() - interval '180 days'
      ORDER BY resolved_at, id LIMIT p_limit FOR UPDATE SKIP LOCKED
    )
    DELETE FROM public.minister_reports r USING candidates c WHERE r.id = c.id;
    GET DIAGNOSTICS deleted = ROW_COUNT;
  $sql$;
BEGIN
  IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN
    RAISE EXCEPTION 'minister reports: expected one retention rule anchor';
  END IF;
  EXECUTE replace(definition, anchor, addition || anchor);
  PERFORM set_config('app.retention_jobs', 'on', true);
  INSERT INTO public.retention_rule_status(rule, interval_hours) VALUES ('minister_reports', 24);
  PERFORM set_config('app.retention_jobs', coalesce(prior, ''), true);
END $$;
--> statement-breakpoint
-- A write that overlapped the writer's account deletion is not kept (the guard of 0282).
SELECT public.account_guard_table('public.minister_reports', 'reporter_id');--> statement-breakpoint
SELECT public.account_guard_table('public.minister_shortlists', 'added_by');
