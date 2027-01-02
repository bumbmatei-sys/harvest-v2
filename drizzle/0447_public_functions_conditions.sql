-- Public functions check their own conditions.
--
-- 1. For each table with a public condition there is a view holding that condition, and the functions that run as the owner read the view. The
--    views are in their own schema, which only the owner can reach; they apply row rules as whoever reads, as reading the table does.
CREATE SCHEMA shown;--> statement-breakpoint
REVOKE ALL ON SCHEMA shown FROM PUBLIC;--> statement-breakpoint
CREATE FUNCTION public.ministry_shown(p_tenant uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(current_setting('app.closing_exempt', true), '') = 'on' OR NOT public.ministry_closing(p_tenant)
$$;--> statement-breakpoint
DO $$
DECLARE item record;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('ministry_profiles', 'false'), ('ministry_profile_fields', 'false'), ('blog_settings', 'false'), ('blog_external_assets', 'false'),
    ('crm_form_addresses', 'false'), ('newsletter_signup_forms', 'false'), ('campaign_response_links', 'false'),
    ('bio_pages', $c$current_setting('app.bio_gallery_cleanup', true) = 'on'$c$),
    ('discover_listings', $c$coalesce(current_setting('app.discover_read', true), '') <> 'on'$c$),
    ('workspace_authors', $c$coalesce(current_setting('app.author_read', true), '') <> 'on'$c$),
    ('workspaces', $c$coalesce(current_setting('app.home_church', true), '') <> 'on'$c$),
    ('workspace_invitations', $c$coalesce(current_setting('app.access_token', true), '') = ''$c$),
    ('social_connections', $c$coalesce(current_setting('app.social_definer', true), '') <> 'on'$c$),
    ('communities', $c$tenant_id::text = current_setting('app.tenant_id', true)
      OR coalesce(current_setting('app.account_export', true), '') = 'on'
      OR public.account_erase_active()
      OR coalesce(current_setting('app.community_member_count', true), '') <> ''
      OR coalesce(current_setting('app.chat_purge', true), '') = 'on'
      OR coalesce(current_setting('app.dm_purge', true), '') = 'on'
      OR coalesce(current_setting('app.community_purge', true), '') <> ''$c$)
  ) AS t(name, otherwise) LOOP
    EXECUTE pg_catalog.format('CREATE VIEW shown.%I WITH (security_invoker = true) AS SELECT * FROM public.%I WHERE %s OR public.ministry_shown(tenant_id)', item.name || '_shown', item.name, item.otherwise);
    EXECUTE pg_catalog.format('REVOKE ALL ON shown.%I FROM PUBLIC', item.name || '_shown');
  END LOOP;
END $$;--> statement-breakpoint
-- The functions that run as the owner: definer functions, and the helpers only they call. The list is written out, so that every database ends
-- with the same functions, whichever roles it has when it is migrated. Writes (UPDATE, INSERT, DELETE) keep the table.
DO $$
DECLARE signature text; item text; def text; updated text;
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.account_export()', 'public.account_sole_owner_ministries(text)', 'public.ads_sync_claim(integer)',
    'public.ads_webhook_apply(text,text,text,text,text,text,timestamp with time zone,jsonb)', 'public.bio_gallery_cleanup_take(uuid[])',
    'public.bio_handle_taken_scoped(text,uuid)', 'public.bio_photo_perform(uuid,text,uuid,jsonb)', 'public.bio_public_articles(text,text[],text)',
    'public.bio_public_catalog(text,uuid,uuid[])', 'public.bio_public_event_follow(text,text[])', 'public.bio_public_gallery_scoped(text,uuid)', 'public.bio_public_giving(text)',
    'public.bio_public_handle_for_blog(text)', 'public.bio_public_live(text,uuid)', 'public.bio_public_page_scoped(text)', 'public.bio_public_pdf_open(text,uuid)',
    'public.bio_public_pdfs(text,uuid)', 'public.bio_public_photo_scoped(text,text)', 'public.bio_public_visibility(text)', 'public.bio_record_click_scoped(text,text,text)',
    'public.bio_record_view(text,text)', 'public.bio_report_giving(text,text,text,text)', 'public.bio_settings_pictures(uuid)',
    'public.bio_submit_message_scoped(text,uuid,timestamp with time zone,text,text,text,text,text)', 'public.bio_transition_scoped(uuid,text,integer)',
    'public.blog_external_asset(uuid)', 'public.blog_external_claim()', 'public.blog_external_refresh(uuid,uuid,integer,text,jsonb)',
    'public.blog_public_latest(uuid,integer,text[],text)', 'public.blog_public_ministry(text,boolean)', 'public.blog_public_post(text,text)',
    'public.blog_public_writers(text,text[])', 'public.blog_scoped(text)', 'public.blog_team_mine(uuid,uuid)', 'public.blog_team_trips()',
    'public.booking_confirm(uuid,text,text,text,text,integer)', 'public.booking_held(uuid)', 'public.booking_public(text)', 'public.booking_read(uuid,integer)',
    'public.campaign_invitation_preview(text)', 'public.catalog_access(text,text,uuid)', 'public.catalog_author(text)', 'public.catalog_author_photo(text)',
    'public.catalog_directory(uuid,text,uuid,integer)', 'public.catalog_landing(text)', 'public.catalog_shelf_counts(uuid,uuid,uuid[])',
    'public.catalog_shelf_prices(uuid,uuid,uuid[])', 'public.catalog_staff_card_prices(uuid,uuid[])', 'public.church_directory_card(uuid)',
    'public.church_directory_map(double precision,double precision,double precision,double precision,text,text,integer,text,jsonb)',
    'public.church_directory_nearby(double precision,double precision,double precision,double precision,double precision,double precision,double precision,text,double precision,uuid,text,integer,text,jsonb)',
    'public.church_directory_search(text,text,uuid)', 'public.church_follow(uuid)', 'public.church_listing_owner(uuid,text,text,text,jsonb,boolean,uuid[])',
    'public.church_network_public_name(uuid)', 'public.church_page(uuid)', 'public.church_referral_counterpart_name(uuid)', 'public.church_referral_destinations(uuid,uuid)',
    'public.church_referral_public_name(uuid)', 'public.community_appeal_submit(text,text)', 'public.community_application_update(uuid,text,jsonb,integer)',
    'public.community_calendar_feed_events(text)', 'public.community_channel_can_read(uuid,uuid,uuid)', 'public.community_chat_actor(text)',
    'public.community_chat_readable_channels(uuid,uuid,text,text)', 'public.community_chat_settings_save(text,boolean,text)',
    'public.community_chat_user_can_read(uuid,uuid,uuid,text)', 'public.community_count_event(text,text)', 'public.community_dm_active(uuid,uuid,text)',
    'public.community_dm_can_send(uuid,uuid,text,text,boolean,text,timestamp with time zone,boolean)', 'public.community_dm_evidence_view(uuid,text)',
    'public.community_dm_list(text,timestamp with time zone,uuid)', 'public.community_dm_participant_allowed(uuid,uuid,uuid)', 'public.community_email_claim(integer)',
    'public.community_enter(text,integer,integer,jsonb,boolean,text,uuid)', 'public.community_forum_actor(text)', 'public.community_forum_items(uuid,text,text,uuid,text,integer)',
    'public.community_harvest_appeal(uuid,uuid,text)', 'public.community_harvest_delete_own(text,text,uuid)', 'public.community_harvest_paused(text)',
    'public.community_harvest_report_community(text,text,text,text)', 'public.community_hold_reason(uuid,uuid,text,text,boolean)', 'public.community_is_archived(uuid,uuid)',
    'public.community_leave(text,text,text)', 'public.community_live_comment_context(text,boolean)', 'public.community_live_comment_post(text,uuid,uuid,text)',
    'public.community_live_cover(text,uuid)', 'public.community_live_list(text,uuid)', 'public.community_live_manager_context(text)',
    'public.community_live_prayer_submit(text,uuid,uuid,text,boolean,boolean,jsonb)', 'public.community_live_reminders(text[])', 'public.community_live_zone(text)',
    'public.community_member_cover(text)', 'public.community_member_invite_link_impl(text,text,uuid,text,boolean)', 'public.community_member_inviter(uuid,uuid,text,boolean)',
    'public.community_member_profile_self(text,text,integer,text,text,text,jsonb,text)', 'public.community_member_roster_page(text,boolean,text,integer)',
    'public.community_message_edit(text,uuid,text,text[])', 'public.community_message_send(text,uuid,uuid,text,text[],uuid)', 'public.community_my_applications()',
    'public.community_my_bans()', 'public.community_my_invites()', 'public.community_points_overview_scoped(uuid,uuid,text,text,jsonb)',
    'public.community_points_scoped(uuid,uuid,text,text,jsonb)', 'public.community_post_save_details(text,uuid,uuid,text,jsonb,text,text,uuid,uuid[],boolean,boolean,jsonb)',
    'public.community_public(text,text)', 'public.community_public_cover(text)', 'public.community_public_picture(text)', 'public.community_report(text,text,text,text,text)',
    'public.community_report_decide_forum(text,uuid,text)', 'public.community_search_events(text,text)',
    'public.community_welcome_events(uuid,uuid,timestamp with time zone,integer)', 'public.connect_count_community_join(text,text)', 'public.connect_intake_source(text,text)',
    'public.connect_invitation_eligible(uuid,uuid,text)', 'public.connect_invitation_enqueue(text,text,text,jsonb,boolean)', 'public.connect_invitation_flow(text)',
    'public.connect_invitation_pending_scoped(text)', 'public.connect_landing_write(uuid,uuid,uuid,integer,text,jsonb,boolean)',
    'public.connect_link_transition(uuid,uuid,text,timestamp with time zone,text)', 'public.connect_record_scan(text,text)', 'public.connect_subject_responses(uuid)',
    'public.contact_connect_source_label(uuid,uuid)', 'public.contact_links_move(uuid,uuid,uuid)', 'public.creator_visible_listings(uuid)',
    'public.crm_form_public_form_scoped(text,text,text)', 'public.crm_form_public_ministry_scoped(text)',
    'public.crm_form_submit_scoped(text,uuid,uuid,timestamp with time zone,jsonb,text,uuid,text,text)', 'public.crm_form_transition_scoped(uuid,uuid,text,text,integer)',
    'public.directory_refuses_unlisted()', 'public.discover_communities(text,boolean,timestamp with time zone,uuid,integer)',
    'public.discover_communities_approved(text,boolean,timestamp with time zone,uuid,integer)', 'public.discover_community_pictures(uuid[])',
    'public.discover_platform_decide(uuid,text,uuid,text,text,text,integer)', 'public.discover_platform_queue(text,integer)', 'public.discover_recommend(text,uuid[],integer)',
    'public.discover_report(text,uuid,text,text)', 'public.discover_search(text,text,text,text,text,boolean,text,integer,integer,boolean,text,jsonb)',
    'public.docs_public_ministry(text)', 'public.event_public_answers(text,text)', 'public.event_public_cover(text,text)', 'public.event_public_rsvp(text,text,text)',
    'public.events_held_sources(uuid,uuid,text,timestamp with time zone,boolean)', 'public.events_perform(uuid,uuid,text,jsonb)', 'public.events_search(uuid,text)',
    'public.events_sources(uuid,uuid,text,timestamp with time zone,boolean)', 'public.file_uses(uuid)', 'public.followed_ministries_all()',
    'public.followup_offer_create(uuid,uuid,text,uuid,text,text)', 'public.followup_offer_path(uuid,text,uuid)', 'public.give_public_page(text)',
    'public.inquiry_church_actor(uuid)', 'public.minister_viewer(uuid)', 'public.ministry_address(uuid)', 'public.ministry_bio_facts(text,text)',
    'public.ministry_closing_office()', 'public.ministry_community_full(text,integer)', 'public.ministry_directory_projection(uuid,text,jsonb,text[])',
    'public.ministry_directory_search(text,text,text,uuid)', 'public.ministry_fake_checkout_open(uuid,text,text,text,uuid,bigint)',
    'public.ministry_follow_by_handle(text,boolean)', 'public.ministry_intake_closed(text,text,timestamp with time zone)', 'public.ministry_listing_facts(uuid,text[],jsonb)',
    'public.ministry_listing_kind(uuid)', 'public.ministry_plan_count(uuid,text)', 'public.ministry_public_cancelled_event(text,text)',
    'public.ministry_public_event_ref(text,text)', 'public.ministry_public_events(text,text)', 'public.ministry_public_give_pages(text)', 'public.ministry_public_giving(text)',
    'public.ministry_public_profile(uuid,text)', 'public.ministry_set_closing(uuid,text,boolean)', 'public.my_events_all()', 'public.my_reading_plans()',
    'public.newsletter_automation_authorize(uuid,uuid,uuid,text)', 'public.newsletter_delivery_authorize(uuid,uuid,uuid,text)', 'public.newsletter_form_counts_clicks(text)',
    'public.newsletter_form_signup_start(text,uuid,uuid,text,text,text,text,text,text)', 'public.newsletter_preference_view(text)', 'public.newsletter_send_moment(uuid,uuid)',
    'public.newsletter_snapshot_audience(integer)', 'public.nl02_accept_form_signup(text,text)', 'public.nl02_accept_signup(text,text)',
    'public.nl02_start_signup(uuid,text,text,text)', 'public.platform_church_directory_queue(text,integer)', 'public.platform_church_referral_review(uuid,boolean,uuid)',
    'public.platform_community_reports(text,integer)', 'public.platform_first_week_totals()', 'public.platform_giving_reports(text,integer)',
    'public.platform_giving_standing(uuid,boolean,text)', 'public.platform_history(timestamp with time zone,text)', 'public.platform_home_counts()',
    'public.platform_ministry_detail(uuid)', 'public.platform_ministry_list(text,text,integer)', 'public.platform_reading_plan_published(integer)',
    'public.platform_reading_plan_queue(integer)', 'public.public_event_search(text,timestamp with time zone,timestamp with time zone,timestamp with time zone,uuid,integer)',
    'public.reading_plan_card(reading_plans)', 'public.reading_plans_published(uuid,integer)', 'public.resolve_connect_landing(text,text)',
    'public.resolve_connect_landing_community(text,text)', 'public.resolve_connect_landing_ministry(text,text)', 'public.resolve_connect_link(text,text)',
    'public.rights_correction_ministries()', 'public.service_for_volunteer_open(uuid,uuid)', 'public.serving_mine_all()', 'public.serving_notices(boolean,uuid[])',
    'public.serving_today(uuid)', 'public.signup_allowed(text)', 'public.social_analytics_claim(integer)',
    'public.social_analytics_complete(uuid,uuid,uuid,integer,text,integer,integer,jsonb,jsonb,jsonb)',
    'public.social_auto_dm_begin(uuid,uuid,uuid,text,text,timestamp with time zone,integer,text,text)', 'public.social_auto_dm_claim(integer)',
    'public.social_auto_dm_finish(uuid,uuid,uuid,text,text,text,integer,text,text)', 'public.social_auto_dm_queue_event()',
    'public.social_inbox_begin_reply(uuid,uuid,uuid,timestamp with time zone)', 'public.social_inbox_claim(text[],integer)',
    'public.social_inbox_complete_reply(uuid,uuid,uuid,text,text,integer)', 'public.social_post_media_grant(uuid,uuid,uuid,integer)', 'public.social_post_media_read(uuid,uuid)',
    'public.social_publish_claim(integer,integer)', 'public.social_publish_media(uuid,uuid,uuid)', 'public.social_publish_repeat()', 'public.social_release_claim(integer)',
    'public.social_resolve_account(text,text)', 'public.store_analytics(uuid)', 'public.store_your_access(uuid,integer,integer)', 'public.workspace_invitation_accept(text)',
    'public.workspace_invitation_decline(text)', 'public.workspace_invitation_preview(text)'
  ] LOOP
    def := pg_catalog.pg_get_functiondef(signature::regprocedure);
    updated := def;
    FOREACH item IN ARRAY ARRAY['ministry_profiles', 'ministry_profile_fields', 'blog_settings', 'blog_external_assets', 'crm_form_addresses', 'newsletter_signup_forms', 'campaign_response_links', 'bio_pages', 'discover_listings', 'workspace_authors', 'workspaces', 'workspace_invitations', 'social_connections', 'communities'] LOOP
      updated := pg_catalog.regexp_replace(updated, '\y(delete)(\s+)(from)(\s+)public\.' || item || '\y', '\1\2\3\4@kept@.' || item, 'gi');
      -- Where the table was named without an alias, its own name stays as the alias, so that `communities.slug` still means it.
      updated := pg_catalog.regexp_replace(updated, '\y(from|join)(\s+)public\.' || item || '\y(?!\s+(as\s+)?(?!(where|join|on|left|right|inner|full|cross|group|order|limit|for|union|intersect|except|and|or|returning|using|natural|window|offset|then|loop|into)\y)[a-z_])',
        '\1\2shown.' || item || '_shown ' || item, 'gi');
      updated := pg_catalog.regexp_replace(updated, '\y(from|join)(\s+)public\.' || item || '\y', '\1\2shown.' || item || '_shown', 'gi');
      updated := pg_catalog.replace(updated, '@kept@.', 'public.');
    END LOOP;
    IF updated = def THEN RAISE EXCEPTION '0447: % has nothing to change', signature; END IF;
    EXECUTE updated;
  END LOOP;
END $$;--> statement-breakpoint
-- 2. Photos, a logo and livestream notes: each function states its conditions itself.
CREATE FUNCTION public.live_notes_readable(p_tenant uuid, p_doc uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM public.docs d JOIN public.workspace_members m ON m.tenant_id = d.tenant_id
      AND m.user_id = nullif(current_setting('app.user_id', true), '')
    WHERE d.tenant_id = p_tenant AND d.id = p_doc AND d.kind = 'document' AND d.deleted_at IS NULL
      AND public.docs_rank(public.access_role(m.tenant_id, m.user_id, 'office', m.role_id), d.owner_id = m.user_id, d.visibility, d.ministry_access,
        (SELECT s.role FROM public.doc_shares s WHERE s.tenant_id = d.tenant_id AND s.doc_id = d.id AND s.user_id = m.user_id)) >= 1)
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.live_notes_readable(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE patch record; def text; found integer;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    (1, 'public.blog_public_album(text,text)', $a$WHERE a.tenant_id = blog.tenant_id AND a.post_id = post.id;$a$,
      $a$WHERE a.tenant_id = blog.tenant_id AND a.post_id = post.id AND a.chosen;$a$),
    (2, 'public.blog_public_image(text,uuid)', $a$WHERE a.tenant_id = blog.tenant_id AND a.file_id = p_file)$a$,
      $a$WHERE a.tenant_id = blog.tenant_id AND a.file_id = p_file AND a.chosen AND EXISTS (SELECT FROM public.blog_posts p
        WHERE p.tenant_id = a.tenant_id AND p.id = a.post_id AND p.status = 'published' AND p.harvest_page))$a$),
    (3, 'public.blog_public_image(text,uuid)', $a$AND f.status = 'ready' AND f.mime IN$a$, $a$AND f.status = 'ready' AND NOT f.social_upload AND f.mime IN$a$),
    (4, 'public.ministry_public_profile(uuid,text)', $a$WHERE tenant_id = p_tenant AND visibility = 'public' AND field = p_image;$a$,
      $a$WHERE tenant_id = p_tenant AND visibility = 'public' AND field = p_image
      AND EXISTS (SELECT FROM shown.ministry_profiles_shown p WHERE p.tenant_id = p_tenant AND p.published);$a$),
    (5, 'public.community_live_notes_operate(text,uuid,text,uuid,integer)', $a$NOT EXISTS (SELECT FROM public.docs d WHERE d.tenant_id=scope_tenant AND d.id=selected)$a$,
      $a$NOT public.live_notes_readable(scope_tenant,selected)$a$)
  ) AS t(n, fn, anchor, replacement) ORDER BY n LOOP
    def := pg_catalog.pg_get_functiondef(patch.fn::regprocedure);
    found := (pg_catalog.length(def) - pg_catalog.length(pg_catalog.replace(def, patch.anchor, ''))) / pg_catalog.length(patch.anchor);
    IF found <> 1 THEN RAISE EXCEPTION '0447: patch % expected its anchor once, found %', patch.n, found; END IF;
    EXECUTE pg_catalog.replace(def, patch.anchor, patch.replacement);
  END LOOP;
END $$;
