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
--> statement-breakpoint
-- The team screens' read flag is one an owner-role policy reads, so every function that clears all flags clears it too. These are the
-- bodies as of 0436, with that one name added.
CREATE OR REPLACE FUNCTION public.blog_scope_clear()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE prior jsonb := '{}'::jsonb; key text;
BEGIN
  FOREACH key IN ARRAY ARRAY['app.blog_public_handle','app.blog_public_tenant','app.blog_public_file','app.blog_publish','app.points_tenant','app.points_community','app.access_tenant','app.account_erase','app.closing_exempt','app.closing_lookup','app.ministry_cancel','app.account_export','app.access_token',
      'app.ads_definer','app.bio_handle','app.bio_tenant','app.campaign_budget_tenant','app.campaign_invite_tenant','app.campaign_invite_token',
      'app.catalog_slug','app.catalog_tenant','app.catalog_learner_tenant','app.catalog_my_notes','app.catalog_progress_tenant','app.chat_purge','app.chat_settings','app.community_definer_tenant','app.community_email_worker','app.community_email_feedback_token',
      'app.community_purge','app.community_takedown','app.community_resolve_email','app.community_resolve_ids','app.community_resolve_invite','app.community_resolve_slug',
      'app.community_resolve_user','app.community_stats_write','app.post_saves_sweep','app.follower_total','app.address_registry','app.inquiries','app.minister_directory_read','app.minister_directory_staff','app.home_church','app.church_directory_staff','app.recent_items_erase','app.crm_contact_stars_erase','app.discover_member_count','app.community_picture_public','app.social_feed_hash','app.community_support_id','app.community_calendar_feed_hash','app.member_invite_community','app.bible_import_language','app.bible_import_version','app.church_network_names','app.church_network_child','app.church_directory_read','app.connect_campaign','app.connect_flow','app.connect_intake_mode',
      'app.connect_invite_id','app.connect_invite_token','app.connect_invite_worker','app.crm_maintenance','app.crm_release','app.connect_join_tenant','app.connect_landing_link','app.connect_metrics',
      'app.connect_purge','app.connect_receipt','app.contact_rotation','app.connect_resolve_code','app.connect_resolve_tenant','app.connect_retention','app.retention_jobs','app.cleanup','app.booking_definer','app.booking_address','app.plan_definer','app.plan_lookup','app.live_notes_doc','app.catalog_my_learning','app.catalog_my_purchases','app.notification_area_lookup','app.campaign_list_progress','app.access_target','app.correction_note','app.docs_visibility','app.file_uses','app.file_gone','app.community_hand_over','app.staff_leaving_tenant','app.staff_leaving_user','app.file_scan','app.signup_check','app.storage_count','app.help_staff','app.blog_heart','app.public_page','app.docs_public_hash','app.serving_forget','app.followup_offer','app.office_release','app.author_read','app.first_week_totals','app.social_release','app.blog_closing','app.blog_report','app.blog_team','app.author_user','app.author_leaving','app.photo_viewer','app.photo_owner','app.restore_journal','app.community_member_count','app.ministry_plan_count','app.store_analytics_tenant','app.live_heartbeat_purge','app.church_referral','app.church_referral_crm','app.manual_giving_contact_tenant','app.discover_viewer_currency','app.checkin_event','app.retention_contact_move',
      'app.connect_version','app.crm_forms_slug','app.crm_forms_tenant','app.discover_platform','app.discover_read','app.dm_evidence_report',
      'app.dm_purge','app.docs_purge','app.bio_gallery_cleanup','app.crm_rights_merge','app.crm_restriction_read','app.rights_retention','app.event_cover_cleanup','app.events_tenant','app.campaign_details','app.mute_lookup','app.serving_team_names','app.event_notice','app.public_event_search','app.reading_plans','app.reading_plan_cleanup','app.my_events','app.ministry_give_list','app.give_public_fundraising','app.give_public_slug',
      'app.give_public_tenant','app.giving_definer','app.giving_definer_tenant','app.giving_public_tenant','app.live_community',
      'app.newsletter_erasure_contact','app.newsletter_erasure_tenant','app.nl02_tenant','app.nl02_private','app.nl_auto_private','app.nl_forms_tenant','app.nl_growth_scan',
      'app.nl_send_insight','app.nl_send_tenant','app.nl_send_worker','app.office_erasure_contact','app.platform_staff','app.platform_ministries',
      'app.social_analytics_worker','app.social_approval_definer','app.social_auto_dm_worker','app.social_definer','app.social_inbox_worker',
      'app.social_media_tenant','app.social_upload_cleanup','app.tenant_id','app.user_id'] LOOP
    prior := prior || pg_catalog.jsonb_build_object(key, coalesce(pg_catalog.current_setting(key, true), ''));
    PERFORM pg_catalog.set_config(key, '', true);
  END LOOP;
  RETURN prior;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.account_self_reset()
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT pg_catalog.set_config(name, '', true) FROM pg_catalog.unnest(ARRAY['app.account_export','app.account_erase','app.closing_exempt','app.closing_lookup','app.ministry_cancel',
    'app.access_tenant','app.access_token','app.ads_definer','app.blog_public_file','app.blog_public_handle','app.blog_public_tenant','app.blog_publish','app.bio_handle','app.bio_tenant','app.campaign_budget_tenant','app.campaign_invite_tenant',
    'app.campaign_invite_token','app.catalog_learner_tenant','app.catalog_my_notes','app.catalog_progress_tenant','app.catalog_slug','app.catalog_tenant',
    'app.chat_purge','app.chat_settings','app.community_definer_tenant','app.community_email_worker','app.community_takedown','app.community_email_feedback_token','app.community_purge','app.community_resolve_email',
    'app.community_resolve_ids','app.community_resolve_invite','app.community_resolve_slug','app.community_resolve_user','app.community_stats_write','app.post_saves_sweep','app.follower_total','app.address_registry','app.inquiries','app.minister_directory_read','app.minister_directory_staff','app.home_church','app.church_directory_staff','app.recent_items_erase','app.crm_contact_stars_erase','app.discover_member_count','app.community_picture_public','app.social_feed_hash','app.community_support_id','app.community_calendar_feed_hash','app.member_invite_community','app.bible_import_language','app.bible_import_version','app.church_network_names','app.church_network_child','app.church_directory_read','app.points_tenant','app.points_community',
    'app.connect_campaign','app.connect_flow','app.connect_intake_mode','app.connect_invite_id','app.connect_invite_token','app.connect_invite_worker','app.crm_maintenance','app.crm_release','app.connect_join_tenant',
    'app.connect_landing_link','app.connect_metrics','app.connect_purge','app.connect_receipt','app.contact_rotation','app.connect_resolve_code','app.connect_resolve_tenant',
    'app.connect_retention','app.retention_jobs','app.cleanup','app.booking_definer','app.booking_address','app.plan_definer','app.plan_lookup','app.live_notes_doc','app.catalog_my_learning','app.catalog_my_purchases','app.notification_area_lookup','app.campaign_list_progress','app.access_target','app.correction_note','app.docs_visibility','app.file_uses','app.file_gone','app.community_hand_over','app.staff_leaving_tenant','app.staff_leaving_user','app.file_scan','app.signup_check','app.storage_count','app.help_staff','app.blog_heart','app.public_page','app.docs_public_hash','app.serving_forget','app.followup_offer','app.office_release','app.author_read','app.first_week_totals','app.social_release','app.blog_closing','app.blog_report','app.blog_team','app.author_user','app.author_leaving','app.photo_viewer','app.photo_owner','app.restore_journal','app.community_member_count','app.ministry_plan_count','app.store_analytics_tenant','app.live_heartbeat_purge','app.church_referral','app.church_referral_crm','app.manual_giving_contact_tenant','app.discover_viewer_currency','app.checkin_event','app.retention_contact_move','app.connect_version','app.crm_forms_slug','app.crm_forms_tenant','app.discover_platform','app.discover_read',
    'app.dm_evidence_report','app.dm_purge','app.docs_purge','app.bio_gallery_cleanup','app.crm_rights_merge','app.crm_restriction_read','app.rights_retention','app.event_cover_cleanup','app.events_tenant','app.campaign_details','app.mute_lookup','app.serving_team_names','app.event_notice','app.public_event_search','app.reading_plans','app.reading_plan_cleanup','app.my_events','app.ministry_give_list','app.give_public_fundraising',
    'app.give_public_slug','app.give_public_tenant','app.giving_definer','app.giving_definer_tenant','app.giving_public_tenant','app.live_community',
    'app.newsletter_erasure_contact','app.newsletter_erasure_tenant','app.nl02_private','app.nl02_tenant','app.nl_auto_private','app.nl_forms_tenant','app.nl_growth_scan',
    'app.nl_send_insight','app.nl_send_tenant','app.nl_send_worker','app.office_erasure_contact','app.platform_staff','app.platform_ministries','app.social_analytics_worker',
    'app.social_approval_definer','app.social_auto_dm_worker','app.social_definer','app.social_inbox_worker','app.social_media_tenant',
    'app.social_upload_cleanup','app.tenant_id']) AS name;
$function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.community_definer_reset()
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT set_config(name, '', true) FROM unnest(ARRAY['app.community_resolve_slug','app.community_definer_tenant','app.community_resolve_ids',
    'app.community_resolve_invite','app.community_resolve_email','app.discover_read','app.community_resolve_user','app.community_purge',
    'app.community_email_worker','app.community_email_feedback_token','app.giving_definer','app.giving_definer_tenant','app.giving_public_tenant',
    'app.give_public_slug','app.give_public_tenant','app.give_public_fundraising',
    'app.catalog_tenant','app.chat_purge','app.chat_settings','app.community_stats_write','app.post_saves_sweep','app.follower_total','app.address_registry','app.inquiries','app.minister_directory_read','app.minister_directory_staff','app.home_church','app.church_directory_staff','app.recent_items_erase','app.crm_contact_stars_erase','app.discover_member_count','app.community_picture_public','app.social_feed_hash','app.community_support_id','app.community_calendar_feed_hash','app.member_invite_community','app.bible_import_language','app.bible_import_version','app.church_network_names','app.church_network_child','app.church_directory_read','app.contact_rotation','app.points_tenant','app.points_community','app.discover_platform',
    'app.dm_evidence_report','app.dm_purge','app.events_tenant','app.campaign_details','app.mute_lookup','app.serving_team_names','app.event_notice','app.public_event_search','app.reading_plans','app.reading_plan_cleanup','app.my_events','app.ministry_give_list','app.live_community',
    'app.account_export','app.retention_jobs','app.cleanup','app.booking_definer','app.booking_address','app.plan_definer','app.plan_lookup','app.live_notes_doc','app.catalog_my_learning','app.catalog_my_purchases','app.notification_area_lookup','app.campaign_list_progress','app.access_target','app.correction_note','app.docs_visibility','app.file_uses','app.file_gone','app.community_hand_over','app.staff_leaving_tenant','app.staff_leaving_user','app.file_scan','app.signup_check','app.storage_count','app.help_staff','app.blog_heart','app.public_page','app.docs_public_hash','app.serving_forget','app.followup_offer','app.office_release','app.author_read','app.first_week_totals','app.social_release','app.blog_closing','app.blog_report','app.blog_team','app.author_user','app.author_leaving','app.photo_viewer','app.photo_owner','app.restore_journal','app.community_member_count','app.ministry_plan_count','app.store_analytics_tenant','app.live_heartbeat_purge','app.church_referral','app.church_referral_crm','app.manual_giving_contact_tenant','app.discover_viewer_currency','app.checkin_event','app.retention_contact_move','app.account_erase','app.closing_exempt','app.closing_lookup','app.ministry_cancel','app.community_takedown','app.platform_ministries']) AS name;
$function$;
