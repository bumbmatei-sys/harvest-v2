ALTER TABLE "community_notifications" DROP CONSTRAINT "community_notification_kind";--> statement-breakpoint
ALTER TABLE "communities" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "communities" ADD COLUMN "archived_visibility" text;--> statement-breakpoint
ALTER TABLE "community_notifications" ADD CONSTRAINT "community_notification_kind" CHECK ("community_notifications"."kind" in ('reply', 'thread_reply', 'like', 'application', 'warning', 'held_decision', 'appeal_decision', 'host_queue', 'chat_mention', 'chat_reply', 'dm', 'live', 'archived'));
--> statement-breakpoint
-- Archiving keeps a community readable and stops new writing and joining. The same guards that refuse a paused community refuse an archived one.
CREATE FUNCTION public.community_is_archived(p_tenant uuid, p_community uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := coalesce(current_setting('app.community_definer_tenant', true), ''); archived boolean;
BEGIN
  PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
  SELECT c.archived_at IS NOT NULL INTO archived FROM public.communities c WHERE c.tenant_id = p_tenant AND c.id = p_community;
  PERFORM set_config('app.community_definer_tenant', prior, true);
  RETURN coalesce(archived, false);
END $$;
REVOKE ALL ON FUNCTION public.community_is_archived(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_is_archived(uuid, uuid) TO harvest_app;
--> statement-breakpoint
-- Nothing new is written in an archived community (SQLSTATE P0423). Changing the words of something old is refused too; deleting, hiding,
-- moderating and account erasure still run.
CREATE FUNCTION public.community_archive_write_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE o jsonb; n jsonb;
BEGIN
  IF NOT public.community_is_archived(NEW.tenant_id, NEW.community_id) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN RAISE EXCEPTION 'community archived' USING ERRCODE = 'P0423'; END IF;
  o := to_jsonb(OLD); n := to_jsonb(NEW);
  IF (n -> 'removed_at' IS DISTINCT FROM o -> 'removed_at') OR (n -> 'deleted_at' IS DISTINCT FROM o -> 'deleted_at') THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM unnest(ARRAY['title', 'body', 'body_text', 'video_url', 'cover_file_id', 'emoji']) k
      WHERE n -> k IS DISTINCT FROM o -> k AND n -> k <> 'null'::jsonb) THEN
    RAISE EXCEPTION 'community archived' USING ERRCODE = 'P0423';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.community_archive_write_guard() FROM PUBLIC, harvest_app;
--> statement-breakpoint
-- No new members and no new or resubmitted applications, through any path.
CREATE FUNCTION public.community_archive_join_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public.community_is_archived(NEW.tenant_id, NEW.community_id) AND (TG_OP = 'INSERT'
      OR (NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('active', 'pending', 'info_requested', 'approved'))) THEN
    RAISE EXCEPTION 'community archived' USING ERRCODE = 'P0423';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.community_archive_join_guard() FROM PUBLIC, harvest_app;
--> statement-breakpoint
DO $$ DECLARE rel text; BEGIN
  FOREACH rel IN ARRAY ARRAY['community_posts','community_comments','community_likes','community_messages','community_message_reactions','community_dm_messages'] LOOP
    EXECUTE format('CREATE TRIGGER community_archive_write_guard BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.community_archive_write_guard()', rel);
  END LOOP;
  FOREACH rel IN ARRAY ARRAY['community_memberships','community_applications'] LOOP
    EXECUTE format('CREATE TRIGGER community_archive_join_guard BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.community_archive_join_guard()', rel);
  END LOOP;
END $$;
--> statement-breakpoint
-- Members are told once, in the app, when their community is archived.
CREATE FUNCTION public.community_archived_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := coalesce(current_setting('app.community_definer_tenant', true), ''); actor text := nullif(current_setting('app.user_id', true), ''); m record;
BEGIN
  PERFORM set_config('app.community_definer_tenant', NEW.tenant_id::text, true);
  FOR m IN SELECT user_id FROM public.community_memberships WHERE tenant_id = NEW.tenant_id AND community_id = NEW.id AND status = 'active' LOOP
    PERFORM public.community_notify_as(actor, NEW.tenant_id, NEW.id, m.user_id, 'archived', 'community', NEW.id::text, NULL, '{}'::jsonb);
  END LOOP;
  PERFORM set_config('app.community_definer_tenant', prior, true);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.community_archived_notice() FROM PUBLIC, harvest_app;
--> statement-breakpoint
CREATE TRIGGER community_archived_notice AFTER UPDATE OF archived_at ON public.communities
  FOR EACH ROW WHEN (OLD.archived_at IS NULL AND NEW.archived_at IS NOT NULL) EXECUTE FUNCTION public.community_archived_notice();
--> statement-breakpoint
-- Nor new channels, categories, invitations, member links, files or live events.
DO $$ DECLARE rel text; BEGIN
  FOREACH rel IN ARRAY ARRAY['community_channels','community_categories','community_invites','community_member_invite_links','community_files','community_live_events'] LOOP
    EXECUTE format('CREATE TRIGGER community_archive_write_guard BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.community_archive_write_guard()', rel);
  END LOOP;
END $$;
--> statement-breakpoint
-- An archived community does not count toward the plan's communities ("Bring back" checks the limit). Otherwise as in 0248.
CREATE OR REPLACE FUNCTION public.ministry_plan_count(p_tenant uuid, p_meter text) RETURNS bigint
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE n bigint;
DECLARE prior text := coalesce(current_setting('app.ministry_plan_count', true), '');
BEGIN
  IF p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid THEN
    RAISE insufficient_privilege USING MESSAGE = 'Ministry usage is counted for the signed-in ministry only.';
  END IF;
  PERFORM set_config('app.ministry_plan_count', 'on', true);
  IF p_meter = 'seats' THEN
    SELECT count(*) INTO n FROM public.workspace_members WHERE tenant_id = p_tenant
      AND public.access_role(tenant_id, user_id, 'plan', role_id) IN ('owner', 'admin');
  ELSIF p_meter = 'contacts' THEN
    SELECT count(*) INTO n FROM public.contacts WHERE tenant_id = p_tenant AND erased_at IS NULL;
  ELSIF p_meter = 'activeProjects' THEN
    SELECT count(*) INTO n FROM public.campaigns WHERE tenant_id = p_tenant AND status = 'active' AND archived_at IS NULL;
  ELSIF p_meter = 'tasks' THEN
    SELECT count(*) INTO n FROM public.crm_tasks WHERE tenant_id = p_tenant AND archived_at IS NULL AND NOT is_milestone;
  ELSIF p_meter = 'communities' THEN
    SELECT count(*) INTO n FROM public.communities WHERE tenant_id = p_tenant AND status <> 'archived' AND archived_at IS NULL;
  ELSIF p_meter = 'communityMembers' THEN
    SELECT count(DISTINCT user_id) INTO n FROM public.community_memberships WHERE tenant_id = p_tenant AND status = 'active';
  ELSIF p_meter = 'courses' THEN
    SELECT count(*) INTO n FROM public.catalog_items WHERE tenant_id = p_tenant AND kind = 'course' AND state <> 'archived';
  ELSIF p_meter = 'digitalProducts' THEN
    SELECT count(*) INTO n FROM public.catalog_items WHERE tenant_id = p_tenant AND kind = 'download' AND state <> 'archived';
  ELSIF p_meter = 'activeEvents' THEN
    SELECT count(*) INTO n FROM public.events WHERE tenant_id = p_tenant AND status = 'published';
  ELSIF p_meter = 'activeForms' THEN
    SELECT count(*) INTO n FROM public.crm_form_addresses a JOIN public.forms f ON (f.tenant_id, f.id) = (a.tenant_id, a.form_id)
      WHERE a.tenant_id = p_tenant AND a.version_id IS NOT NULL AND f.archived_at IS NULL;
  ELSIF p_meter = 'qrCodes' THEN
    SELECT count(*) INTO n FROM public.campaign_response_links WHERE tenant_id = p_tenant AND status = 'published';
  ELSIF p_meter = 'activeFundraisers' THEN
    SELECT count(*) INTO n FROM public.fundraising_campaigns WHERE tenant_id = p_tenant AND status = 'published';
  ELSIF p_meter = 'storageBytes' THEN
    SELECT coalesce(sum(size), 0) INTO n FROM public.files WHERE tenant_id = p_tenant;
  ELSIF p_meter = 'socialAccounts' THEN
    SELECT count(*) INTO n FROM public.social_connections WHERE tenant_id = p_tenant AND status = 'active'
      AND platform NOT IN ('wordpress', 'shopify', 'wix', 'webflow');
  ELSIF p_meter = 'newsletterSends' THEN
    SELECT count(*) INTO n FROM public.newsletter_deliveries WHERE tenant_id = p_tenant AND state <> 'skipped'
      AND selected_at >= date_trunc('month', now() AT TIME ZONE 'utc') AT TIME ZONE 'utc';
  ELSIF p_meter = 'automations' THEN
    SELECT count(*) INTO n FROM public.newsletter_automations WHERE tenant_id = p_tenant AND state = 'active';
  ELSE
    RAISE invalid_parameter_value USING MESSAGE = 'Unknown ministry plan meter.';
  END IF;
  PERFORM set_config('app.ministry_plan_count', prior, true);
  RETURN coalesce(n, 0);
END $$;
