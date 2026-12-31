-- The Harvest team's Home, Ministries and History (harvest-team drawing). Staff read them only through these functions, and they return names, plan,
-- dates, public page state and counts: never a ministry's people, gifts, messages, notes, answers or files. The flag below opens read policies for the
-- migration owner only, which the functions set and clear; the application role has no policy for it.
DO $$ DECLARE rel text; BEGIN
  FOREACH rel IN ARRAY ARRAY['workspaces','ministry_plans','ministry_closings','giving_standing','giving_reports','discover_reports','community_harvest_reports',
      'help_reports','workspace_members','ministry_profiles','ministry_profile_fields','bio_pages','reading_plans'] LOOP
    EXECUTE format($p$CREATE POLICY platform_ministries_read ON public.%I FOR SELECT TO %I USING (current_setting('app.platform_ministries', true) = 'on')$p$, rel, current_user);
  END LOOP;
END $$;
--> statement-breakpoint
-- Internal: whether a ministry is open, closing or has its page hidden by staff. 'closing' wins.
CREATE FUNCTION public.ministry_staff_state(p_tenant uuid) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public.ministry_closing(p_tenant) THEN RETURN 'closing'; END IF;
  IF public.giving_hidden(p_tenant) THEN RETURN 'hidden'; END IF;
  RETURN 'open';
END $$;
--> statement-breakpoint
-- Without the query compiler (jit): these small counts are read in milliseconds, and compiling them under row policies takes seconds.
CREATE FUNCTION public.platform_home_counts() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.platform_staff_require('answer', false);
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.platform_ministries', 'on', true);
  PERFORM set_config('app.help_staff', 'on', true);
  PERFORM set_config('app.community_takedown', 'on', true);
  PERFORM set_config('app.church_directory_staff', 'on', true);
  PERFORM set_config('app.church_directory_read', 'on', true);
  PERFORM set_config('app.platform_staff', 'on', true);
  SELECT jsonb_build_object(
    'problems', (SELECT count(*) FROM public.help_reports r WHERE r.state <> 'fixed'),
    'stuck', (SELECT count(DISTINCT r.user_id) FROM public.help_reports r WHERE r.state <> 'fixed' AND r.weight = 'stuck'),
    'communities', (SELECT count(*) FROM public.community_harvest_reports r WHERE r.status = 'open'),
    'churches', (SELECT count(*) FROM public.church_directory_entries e
      JOIN public.ministry_profiles p ON p.tenant_id = e.tenant_id AND p.published
      JOIN public.ministry_profile_fields n ON n.tenant_id = e.tenant_id AND n.field = 'name' AND n.visibility = 'public'
      WHERE e.opted_in AND e.rejected_reason IS NULL AND e.suspended_at IS NULL
        AND (e.verified_at IS NULL OR coalesce(e.verified_facts <> public.church_listing_facts(e.tenant_id), false))),
    'giving', (SELECT count(*) FROM public.giving_reports r WHERE r.status = 'open'),
    'readingPlans', (SELECT count(*) FROM public.reading_plans r WHERE r.status = 'submitted'),
    'knownIssues', (SELECT count(*) FROM public.help_issues i WHERE i.published_at IS NOT NULL AND i.state <> 'fixed'),
    'lastNews', (SELECT max(n.published_at) FROM public.help_news n),
    'ministries', (SELECT count(*) FROM public.workspaces),
    'newThisWeek', (SELECT count(*) FROM public.workspaces w WHERE w.created_at > now() - interval '7 days'),
    'plans', (SELECT jsonb_object_agg(k.plan, (SELECT count(*) FROM public.workspaces w LEFT JOIN public.ministry_plans m ON m.tenant_id = w.tenant_id
        WHERE coalesce(m.plan, 'free') = k.plan)) FROM unnest(ARRAY['free','starter','pro','organization']) AS k(plan)),
    'team', (SELECT count(*) FROM public.platform_staff s WHERE s.revoked_at IS NULL))
  INTO result;
  PERFORM set_config('app.platform_ministries', '', true);
  PERFORM set_config('app.help_staff', '', true);
  PERFORM set_config('app.community_takedown', '', true);
  PERFORM set_config('app.church_directory_staff', '', true);
  PERFORM set_config('app.church_directory_read', '', true);
  PERFORM set_config('app.platform_staff', '', true);
  RETURN result;
END $$;

--> statement-breakpoint
-- The Ministries list: name, plan, since when and state, at most 50 at a time. A search is logged, without its words, and limited.
CREATE FUNCTION public.platform_ministry_list(p_search text, p_filter text, p_offset integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); needle text := btrim(coalesce(p_search, '')); result jsonb;
BEGIN
  PERFORM public.platform_staff_require('answer', false);
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF p_filter IS NULL OR p_filter NOT IN ('all', 'paying', 'closing', 'hidden') OR length(needle) > 100 THEN RAISE EXCEPTION 'invalid search' USING ERRCODE = '22023'; END IF;
  IF needle <> '' THEN
    PERFORM set_config('app.platform_staff', 'on', true);
    PERFORM pg_advisory_xact_lock(hashtextextended('platform-search:' || actor, 0));
    IF (SELECT count(*) FROM public.platform_staff_audit a WHERE a.actor_id = actor AND a.action = 'ministries.search' AND a.created_at > now() - interval '10 minutes') >= 60 THEN
      RAISE EXCEPTION 'search limit' USING ERRCODE = 'P0001';
    END IF;
    PERFORM set_config('app.platform_staff', '', true);
    PERFORM public.platform_staff_log(actor, 'ministries.search', 'ministries', 'list', NULL);
  ELSE
    -- Loading the list is kept as the other staff lists are; History does not show it.
    PERFORM public.platform_staff_log(actor, 'ministries.list', 'ministries', 'list', NULL);
  END IF;
  PERFORM set_config('app.platform_ministries', 'on', true);
  WITH ministries AS MATERIALIZED (
    SELECT w.tenant_id, w.name, w.created_at, coalesce(m.plan, 'free') AS plan, public.ministry_staff_state(w.tenant_id) AS state
    FROM public.workspaces w LEFT JOIN public.ministry_plans m ON m.tenant_id = w.tenant_id
  ), matched AS (
    SELECT * FROM ministries x WHERE (needle = '' OR strpos(lower(x.name), lower(needle)) > 0)
      AND CASE p_filter WHEN 'paying' THEN x.plan <> 'free' WHEN 'closing' THEN x.state = 'closing' WHEN 'hidden' THEN x.state = 'hidden' ELSE true END
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM ministries),
    'matched', (SELECT count(*) FROM matched),
    'rows', coalesce((SELECT jsonb_agg(jsonb_build_object('id', q.tenant_id, 'name', q.name, 'plan', q.plan, 'since', q.created_at, 'state', q.state) ORDER BY lower(q.name), q.tenant_id)
      FROM (SELECT * FROM matched ORDER BY lower(name), tenant_id LIMIT 50 OFFSET greatest(0, least(coalesce(p_offset, 0), 100000))) q), '[]'))
  INTO result;
  PERFORM set_config('app.platform_ministries', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
-- One ministry, with a check from the last 15 minutes. NULL for one that does not exist. Contact is only what the ministry published for everyone.
CREATE FUNCTION public.platform_ministry_detail(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  PERFORM public.platform_staff_require('answer', true);
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.platform_ministries', 'on', true);
  SELECT jsonb_build_object('id', w.tenant_id, 'name', w.name, 'plan', coalesce(m.plan, 'free'), 'since', w.created_at,
    'state', public.ministry_staff_state(w.tenant_id),
    'handle', (SELECT b.handle FROM public.bio_pages b WHERE b.tenant_id = w.tenant_id AND b.status = 'published'),
    'contact', (SELECT f.value #>> '{}' FROM public.ministry_profiles p JOIN public.ministry_profile_fields f ON f.tenant_id = p.tenant_id
      WHERE p.tenant_id = w.tenant_id AND p.published AND f.field = 'email' AND f.visibility = 'public'),
    'problems', (SELECT count(*) FROM public.help_reports r WHERE r.kind = 'problem' AND r.state <> 'fixed'
      AND EXISTS (SELECT FROM public.workspace_members wm WHERE wm.tenant_id = w.tenant_id AND wm.user_id = r.user_id)),
    'reports', (SELECT count(*) FROM public.community_harvest_reports r WHERE r.tenant_id = w.tenant_id AND r.status = 'open')
      + (SELECT count(*) FROM public.giving_reports r WHERE r.tenant_id = w.tenant_id AND r.status = 'open')
      + (SELECT count(*) FROM public.discover_reports r WHERE r.tenant_id = w.tenant_id AND r.status = 'open'))
  INTO result FROM public.workspaces w LEFT JOIN public.ministry_plans m ON m.tenant_id = w.tenant_id WHERE w.tenant_id = p_tenant;
  PERFORM set_config('app.platform_ministries', '', true);
  IF result IS NOT NULL THEN PERFORM public.platform_staff_log(actor, 'ministries.open', 'ministry', p_tenant::text, p_tenant); END IF;
  RETURN result;
END $$;
--> statement-breakpoint
-- History, newest first, for Owners and Admins: who, what, when and, for a person of the team or a ministry, which. Never anything a report said.
CREATE FUNCTION public.platform_history(p_before timestamptz, p_actor text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.platform_staff_require('publish', false);
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.platform_staff', 'on', true);
  PERFORM set_config('app.platform_ministries', 'on', true);
  WITH chosen AS MATERIALIZED (
    SELECT a.* FROM public.platform_staff_audit a
    WHERE (p_before IS NULL OR a.created_at < p_before) AND (p_actor IS NULL OR a.actor_id = p_actor)
      -- Passing the second check and loading a list are kept, not listed: History shows what was done and what was opened.
      AND a.action <> ALL (ARRAY['staff.check.passed','help.list','discover.queue','discover.reports','reading_plan.queue','church_directory.queue',
        'church_referral.spam_queue','ministries.list','giving.reports','community.reports','minister_directory.reports','totals.first_week'])
    ORDER BY a.created_at DESC, a.id DESC LIMIT 50
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'at', c.created_at, 'action', c.action, 'actorId', c.actor_id,
    'actor', coalesce((SELECT u.name FROM public.users u WHERE u.id = c.actor_id), c.actor_id),
    'target', CASE c.target_type
      WHEN 'user' THEN (SELECT u.name FROM public.users u WHERE u.id = c.target_id)
      ELSE (SELECT w.name FROM public.workspaces w WHERE w.tenant_id = c.tenant_id) END) ORDER BY c.created_at DESC, c.id DESC), '[]')
  INTO result FROM chosen c;
  PERFORM set_config('app.platform_staff', '', true);
  PERFORM set_config('app.platform_ministries', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
-- The team list also says when each member last signed in.
CREATE OR REPLACE FUNCTION public.platform_team_list() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.platform_staff_require('team', false);
  PERFORM set_config('app.platform_staff', 'on', true);
  SELECT jsonb_build_object(
    'members', coalesce((SELECT jsonb_agg(jsonb_build_object('userId', s.user_id, 'name', u.name, 'email', u.email, 'role', s.role, 'since', s.created_at,
        'protected', EXISTS (SELECT FROM public.platform_passkeys p WHERE p.user_id = s.user_id) OR EXISTS (SELECT FROM public.platform_authenticators a WHERE a.user_id = s.user_id),
        'signedIn', (SELECT max(v.created_at) FROM public.sessions v WHERE v.user_id = s.user_id))
        ORDER BY s.created_at, s.user_id) FROM public.platform_staff s JOIN public.users u ON u.id = s.user_id WHERE s.revoked_at IS NULL), '[]'),
    'invitations', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'role', i.role, 'expiresAt', i.expires_at) ORDER BY i.created_at, i.id)
        FROM public.platform_invitations i WHERE i.expires_at > now()), '[]'))
  INTO result;
  PERFORM set_config('app.platform_staff', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
DO $$ DECLARE fn text; BEGIN
  FOREACH fn IN ARRAY ARRAY['ministry_staff_state(uuid)','platform_home_counts()','platform_ministry_list(text,text,integer)','platform_ministry_detail(uuid)','platform_history(timestamptz,text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, harvest_app', fn);
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM harvest_worker', fn); END IF;
    IF fn NOT LIKE 'ministry_staff_state%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO harvest_app', fn); END IF;
  END LOOP;
END $$;
