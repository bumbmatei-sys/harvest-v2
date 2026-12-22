-- A write that overlapped an account deletion survived it: it waited on the account's row, which the deletion holds, then went in anyway, because
-- the row is still there as a tombstone. Every table account deletion empties now asks account_lock_present (0272) as the row goes in, and skips a
-- row for a deleted account; it skips rather than raises so a bulk or fan-out write keeps its other rows. A new personal table needs one line:
--   SELECT public.account_guard_table('public.the_table', 'user_id');
-- and the DELETE in account_delete; tests/integration/deletion-race.test.ts fails until both are there.
CREATE FUNCTION public.account_write_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE person text := pg_catalog.to_jsonb(NEW) ->> TG_ARGV[0];
BEGIN
  IF person IS NULL OR public.account_lock_present(person) THEN RETURN NEW; END IF;
  -- Only a deleted account is skipped: an id with no account at all keeps failing on its foreign key, as before.
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = person) THEN RETURN NEW; END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
-- A tombstone never changes again: no late email change, photo, name or language can put the person back.
CREATE FUNCTION public.account_tombstone_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RETURN NULL;
END $$;--> statement-breakpoint
-- BEFORE triggers run in name order: the guard's name sorts first, so no other trigger takes a lock for a row that will be skipped.
-- UPDATE is guarded only when the row changes hands: other updates find the row already deleted, and locking another person's account on every
-- update could deadlock with that person's own deletion.
CREATE FUNCTION public.account_guard_table(p_table regclass, p_column text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  EXECUTE pg_catalog.format('CREATE TRIGGER %I BEFORE INSERT ON %s FOR EACH ROW EXECUTE FUNCTION public.account_write_guard(%L)',
    'a_account_present_insert_' || p_column, p_table, p_column);
  EXECUTE pg_catalog.format('CREATE TRIGGER %I BEFORE UPDATE OF %I ON %s FOR EACH ROW WHEN (OLD.%I IS DISTINCT FROM NEW.%I) EXECUTE FUNCTION public.account_write_guard(%L)',
    'a_account_present_update_' || p_column, p_column, p_table, p_column, p_column, p_column);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.account_write_guard(), public.account_tombstone_guard(), public.account_guard_table(regclass, text) FROM PUBLIC;--> statement-breakpoint
CREATE TRIGGER a_account_tombstone_guard BEFORE UPDATE ON public.users FOR EACH ROW
  WHEN (OLD.email LIKE 'deleted-%@deleted.invalid') EXECUTE FUNCTION public.account_tombstone_guard();--> statement-breakpoint
DO $$ DECLARE pair text[]; BEGIN
  FOREACH pair SLICE 1 IN ARRAY ARRAY[
    ARRAY['sessions','user_id'], ARRAY['accounts','user_id'], ARRAY['email_change_requests','user_id'], ARRAY['user_profiles','user_id'],
    ARRAY['workspace_members','user_id'], ARRAY['platform_staff','user_id'], ARRAY['account_export_requests','user_id'],
    ARRAY['community_memberships','user_id'], ARRAY['community_member_profiles','user_id'], ARRAY['community_applications','user_id'],
    ARRAY['community_appeals','user_id'], ARRAY['community_warnings','user_id'], ARRAY['community_exits','user_id'],
    ARRAY['community_channel_members','user_id'], ARRAY['community_channel_reads','user_id'], ARRAY['community_notifications','recipient_id'],
    ARRAY['community_email_deliveries','recipient_id'], ARRAY['community_files','uploader_id'], ARRAY['community_dm_messages','author_id'],
    ARRAY['community_dm_participants','user_id'], ARRAY['community_dm_blocks','blocker_id'], ARRAY['community_dm_blocks','blocked_id'],
    ARRAY['community_likes','user_id'], ARRAY['community_message_reactions','user_id'], ARRAY['community_live_prayers','author_id'],
    ARRAY['catalog_enrolments','user_id'], ARRAY['catalog_progress','user_id'], ARRAY['catalog_notes','user_id'], ARRAY['catalog_reviews','user_id'],
    ARRAY['entitlements','user_id'], ARRAY['event_rsvps','user_id'], ARRAY['event_checkin_limits','staff_id'],
    ARRAY['connect_response_subjects','user_id'], ARRAY['response_account_claims','user_id'], ARRAY['connect_claim_completions','user_id'],
    ARRAY['church_follows','user_id'], ARRAY['personal_prayers','user_id'], ARRAY['personal_pins','user_id'], ARRAY['personal_reminders','user_id'],
    ARRAY['personal_notes','user_id'], ARRAY['note_folders','user_id'], ARRAY['doc_favorites','user_id'], ARRAY['doc_notifications','user_id'],
    ARRAY['doc_page_shares','user_id'], ARRAY['doc_shares','user_id'], ARRAY['crm_notification_preferences','user_id'],
    ARRAY['notification_area_preferences','user_id'], ARRAY['crm_notifications','recipient_user_id'], ARRAY['crm_saved_views','owner_user_id'],
    ARRAY['social_approval_notices','recipient_user_id'], ARRAY['discover_reports','reporter_id'], ARRAY['discover_saves','user_id'],
    ARRAY['office_connections','owner_user_id'], ARRAY['community_view_presence','user_id'], ARRAY['community_member_invite_referrals','invitee_id'],
    ARRAY['minister_profiles','user_id']] LOOP
    PERFORM public.account_guard_table(('public.' || pair[1])::regclass, pair[2]);
  END LOOP;
END $$;--> statement-breakpoint
-- Rows left by accounts already deleted (their cascades never fired: the account row stays). Under forced row security the owner sees none of
-- them without a policy of its own, so one is made for this step only.
DO $$ DECLARE pair text[]; BEGIN
  FOREACH pair SLICE 1 IN ARRAY ARRAY[ARRAY['email_change_requests','user_id'], ARRAY['community_view_presence','user_id'], ARRAY['community_member_invite_referrals','invitee_id']] LOOP
    EXECUTE format('CREATE POLICY deletion_backfill ON public.%I TO %I USING (true)', pair[1], current_user);
    EXECUTE format('DELETE FROM public.%I x USING public.users u WHERE u.id = x.%I AND u.email LIKE ''deleted-%%@deleted.invalid''', pair[1], pair[2]);
    EXECUTE format('DROP POLICY deletion_backfill ON public.%I', pair[1]);
  END LOOP;
END $$;--> statement-breakpoint
DO $$ DECLARE definition text; anchor constant text := 'DELETE FROM public.sessions WHERE user_id = actor;';
  live text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$;
  pair text[];
BEGIN
  EXECUTE format($p$CREATE POLICY account_erase_user_id ON public.email_change_requests TO %I
    USING (user_id = nullif(current_setting('app.user_id', true), '') AND %s)$p$, current_user, live);
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'expected one "%" in account_delete', anchor;
  END IF;
  -- Cascades to users that never fire, because the account row stays.
  FOREACH pair SLICE 1 IN ARRAY ARRAY[ARRAY['community_view_presence','user_id'], ARRAY['community_member_invite_referrals','invitee_id']] LOOP
    EXECUTE format($p$CREATE POLICY %I ON public.%I TO %I USING (%I = nullif(current_setting('app.user_id', true), '') AND %s)$p$,
      'account_erase_' || pair[2], pair[1], current_user, pair[2], live);
  END LOOP;
  EXECUTE pg_catalog.replace(definition, anchor, 'DELETE FROM public.email_change_requests WHERE user_id = actor;
  DELETE FROM public.community_view_presence WHERE user_id = actor;
  DELETE FROM public.community_member_invite_referrals WHERE invitee_id = actor;
  ' || anchor);
END $$;
