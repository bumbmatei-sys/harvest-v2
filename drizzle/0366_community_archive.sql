ALTER TABLE "community_notifications" DROP CONSTRAINT "community_notification_kind";--> statement-breakpoint
ALTER TABLE "communities" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "communities" ADD COLUMN "archived_visibility" text;--> statement-breakpoint
ALTER TABLE "community_notifications" ADD CONSTRAINT "community_notification_kind" CHECK ("community_notifications"."kind" in ('reply', 'thread_reply', 'like', 'application', 'warning', 'held_decision', 'appeal_decision', 'host_queue', 'chat_mention', 'chat_reply', 'dm', 'live', 'archived'));
--> statement-breakpoint
-- Archiving keeps a community readable and stops new writing and joining. The same guards that refuse a paused community refuse an archived one.
CREATE FUNCTION public.community_is_archived(p_tenant uuid, p_community uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := current_setting('app.community_definer_tenant', true); archived boolean;
BEGIN
  PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
  SELECT c.archived_at IS NOT NULL INTO archived FROM public.communities c WHERE c.tenant_id = p_tenant AND c.id = p_community;
  PERFORM set_config('app.community_definer_tenant', coalesce(previous, ''), true);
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
DECLARE previous text := current_setting('app.community_definer_tenant', true); actor text := nullif(current_setting('app.user_id', true), ''); m record;
BEGIN
  PERFORM set_config('app.community_definer_tenant', NEW.tenant_id::text, true);
  FOR m IN SELECT user_id FROM public.community_memberships WHERE tenant_id = NEW.tenant_id AND community_id = NEW.id AND status = 'active' LOOP
    PERFORM public.community_notify_as(actor, NEW.tenant_id, NEW.id, m.user_id, 'archived', 'community', NEW.id::text, NULL, '{}'::jsonb);
  END LOOP;
  PERFORM set_config('app.community_definer_tenant', coalesce(previous, ''), true);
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
-- An archived community does not count toward the plan's communities ("Bring back" checks the limit). Only that line of the live function is
-- changed: a full copy would undo later changes to it (0328 counts a repeating event once).
DO $patch$
DECLARE anchor text := $a$FROM public.communities WHERE tenant_id = p_tenant AND status <> 'archived';$a$; definition text;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.ministry_plan_count(uuid,text)'::regprocedure);
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'expected one communities count in ministry_plan_count';
  END IF;
  EXECUTE pg_catalog.replace(definition, anchor, $b$FROM public.communities WHERE tenant_id = p_tenant AND status <> 'archived' AND archived_at IS NULL;$b$);
END
$patch$;
