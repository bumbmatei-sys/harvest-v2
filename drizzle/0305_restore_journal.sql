-- U01-11: the deletion record used only to do deletions again after a restore (policy pack section 4a, design
-- docs/superpowers/specs/2026-12-22-restore-journal-design.md). Internal ids, a kind, a UTC day, and a purpose and channel where the kind needs
-- them: no names, addresses, hashes, free text or times. Written by triggers in the same transaction as the act, so a failed write fails the act.
-- Nothing is exported or switched on by this migration.
CREATE TABLE public.restore_journal (
  seq bigserial PRIMARY KEY,
  kind text NOT NULL CONSTRAINT restore_journal_kind CHECK (kind IN ('contact_erased','contact_merged','account_deleted','consent_withdrawn',
    'connect_response_erased','connect_response_withdrawn','referral_withdrawn','referral_erased','contact_restricted','newsletter_list_unsubscribed',
    'newsletter_blocked','community_email_blocked','community_email_off','ministry_member_removed','community_member_removed','community_member_banned',
    'serving_ended','invite_blocked')
    -- A person deleting their own item: registered one line at a time with restore_journal_own().
    OR kind ~ '^own_[a-z_]+_deleted$'),
  tenant_id uuid,
  scope_id text,
  subject_id text NOT NULL,
  into_id text,
  purpose text,
  channel text,
  day date NOT NULL DEFAULT ((now() AT TIME ZONE 'UTC')::date)
);--> statement-breakpoint
ALTER TABLE public.restore_journal ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.restore_journal FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.restore_journal FROM PUBLIC, harvest_app;--> statement-breakpoint
REVOKE ALL ON SEQUENCE public.restore_journal_seq_seq FROM PUBLIC, harvest_app;--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN
    REVOKE ALL ON public.restore_journal FROM harvest_worker;
  END IF;
  EXECUTE format($p$CREATE POLICY restore_journal_owner ON public.restore_journal TO %I
    USING (current_setting('app.restore_journal', true) = 'on') WITH CHECK (current_setting('app.restore_journal', true) = 'on')$p$, current_user);
  -- The trigger reads which person a subscriber is, on paths where the owner has no other sight of it: that ministry's rows, only while asking.
  EXECUTE format($p$CREATE POLICY restore_journal_subscriber ON public.newsletter_subscribers FOR SELECT TO %I
    USING (tenant_id::text = current_setting('app.restore_journal', true))$p$, current_user);
END $$;--> statement-breakpoint
CREATE FUNCTION public.restore_journal_add(p_kind text, p_tenant uuid, p_scope text, p_subject text, p_into text DEFAULT NULL,
  p_purpose text DEFAULT NULL, p_channel text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.restore_journal', true), '');
BEGIN
  -- An act on a row that no longer names a person (a detached author) has nothing to do again.
  IF p_subject IS NULL THEN RETURN; END IF;
  PERFORM set_config('app.restore_journal', 'on', true);
  INSERT INTO public.restore_journal(kind, tenant_id, scope_id, subject_id, into_id, purpose, channel)
    VALUES (p_kind, p_tenant, p_scope, p_subject, p_into, p_purpose, p_channel);
  PERFORM set_config('app.restore_journal', previous, true);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.restore_journal_add(text,uuid,text,text,text,text,text) FROM PUBLIC, harvest_app;--> statement-breakpoint
-- One trigger function; the trigger's WHEN clause says which rows are acts, and its argument says the kind.
CREATE FUNCTION public.restore_journal_trigger() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE kind constant text := TG_ARGV[0]; merged_into text; person text; delivery record; previous text;
BEGIN
  CASE kind
  WHEN 'contact_erased' THEN
    -- Before the erasure re-keys the person. A merge erases its source: that is recorded as the merge, not as an erasure.
    merged_into := nullif(current_setting('app.restore_merge_into', true), '');
    IF merged_into IS NULL THEN PERFORM public.restore_journal_add(kind, OLD.tenant_id, NULL, OLD.id::text);
    ELSE PERFORM public.restore_journal_add('contact_merged', OLD.tenant_id, NULL, OLD.id::text, merged_into); END IF;
  WHEN 'account_deleted' THEN PERFORM public.restore_journal_add(kind, NULL, NULL, NEW.user_id);
  WHEN 'consent_withdrawn' THEN PERFORM public.restore_journal_add(kind, NEW.tenant_id, NULL, NEW.contact_id::text, NULL, NEW.purpose, NEW.channel);
  WHEN 'connect_response_erased' THEN PERFORM public.restore_journal_add(kind, OLD.tenant_id, NULL, OLD.id::text);
  WHEN 'connect_response_withdrawn' THEN PERFORM public.restore_journal_add(kind, NEW.tenant_id, NULL, NEW.response_id::text, NULL, NEW.purpose, NEW.channel);
  WHEN 'referral_withdrawn' THEN PERFORM public.restore_journal_add(kind, NEW.sending_tenant, NULL, NEW.id::text);
  WHEN 'referral_erased' THEN PERFORM public.restore_journal_add(kind, OLD.sending_tenant, NULL, OLD.id::text);
  WHEN 'contact_restricted' THEN PERFORM public.restore_journal_add(kind, NEW.tenant_id, NULL, NEW.contact_id::text);
  WHEN 'newsletter_list_unsubscribed' THEN
    previous := coalesce(current_setting('app.restore_journal', true), '');
    PERFORM set_config('app.restore_journal', NEW.tenant_id::text, true);
    SELECT s.contact_id::text INTO person FROM public.newsletter_subscribers s WHERE s.tenant_id = NEW.tenant_id AND s.id = NEW.subscriber_id;
    PERFORM set_config('app.restore_journal', previous, true);
    -- Row security hiding the subscriber must not lose the record silently.
    IF person IS NULL THEN RAISE EXCEPTION 'restore journal: subscriber not readable'; END IF;
    PERFORM public.restore_journal_add(kind, NEW.tenant_id, NEW.list_id::text, person, NULL, NULL, 'email');
  WHEN 'newsletter_blocked' THEN PERFORM public.restore_journal_add(kind, NEW.tenant_id, NULL, NEW.contact_id::text, NULL, NULL, 'email');
  WHEN 'community_email_off' THEN PERFORM public.restore_journal_add(kind, NEW.tenant_id, NEW.community_id::text, NEW.user_id, NULL, NULL, 'email');
  WHEN 'community_email_blocked' THEN
    SELECT d.tenant_id, d.community_id::text, d.recipient_id INTO delivery FROM public.community_email_deliveries d WHERE d.id = NEW.delivery_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'restore journal: delivery not readable'; END IF;
    PERFORM public.restore_journal_add(kind, delivery.tenant_id, delivery.community_id, delivery.recipient_id, NULL, NULL, 'email');
  WHEN 'ministry_member_removed' THEN PERFORM public.restore_journal_add(kind, OLD.tenant_id, NULL, OLD.user_id);
  WHEN 'community_member_removed' THEN PERFORM public.restore_journal_add(kind, NEW.tenant_id, NEW.community_id::text, NEW.user_id);
  WHEN 'community_member_banned' THEN PERFORM public.restore_journal_add(kind, NEW.tenant_id, NEW.community_id::text, NEW.user_id);
  WHEN 'invite_blocked' THEN PERFORM public.restore_journal_add(kind, NEW.tenant_id, NULL, NEW.account_id);
  WHEN 'serving_ended' THEN
    -- "Past" by the ministry's own date (0294): the trigger's clause only lets through dates that can be past somewhere.
    IF NEW.end_date < NEW.start_date OR NEW.end_date <= public.serving_today(NEW.tenant_id) THEN
      PERFORM public.restore_journal_add(kind, NEW.tenant_id, NULL, NEW.id::text);
    END IF;
  WHEN 'own_message_deleted' THEN PERFORM public.restore_journal_add(kind, NEW.tenant_id, NEW.community_id::text, NEW.id::text);
  ELSE
    -- A row registered with restore_journal_own(): the person's column and the row's own key column.
    IF TG_NARGS <> 3 THEN RAISE EXCEPTION 'restore journal: unknown kind %', kind; END IF;
    PERFORM public.restore_journal_add(kind, NULL, pg_catalog.to_jsonb(OLD) ->> TG_ARGV[1], pg_catalog.to_jsonb(OLD) ->> TG_ARGV[2]);
  END CASE;
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.restore_journal_trigger() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER restore_journal AFTER UPDATE OF erased_at ON public.contacts FOR EACH ROW
  WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL) EXECUTE FUNCTION public.restore_journal_trigger('contact_erased');--> statement-breakpoint
CREATE TRIGGER restore_journal AFTER INSERT ON public.volunteer_invite_blocks FOR EACH ROW EXECUTE FUNCTION public.restore_journal_trigger('invite_blocked');--> statement-breakpoint
-- A stop: an end date that is past (the ministry's today counts) or before the start. A planned later end is not a removal yet.
CREATE TRIGGER restore_journal AFTER UPDATE OF end_date ON public.volunteers FOR EACH ROW
  WHEN (NEW.end_date IS DISTINCT FROM OLD.end_date AND NEW.end_date IS NOT NULL
    AND (NEW.end_date <= (now() AT TIME ZONE 'UTC')::date + 1 OR NEW.end_date < NEW.start_date))
  EXECUTE FUNCTION public.restore_journal_trigger('serving_ended');--> statement-breakpoint
CREATE TRIGGER restore_journal AFTER INSERT ON public.account_deletions FOR EACH ROW EXECUTE FUNCTION public.restore_journal_trigger('account_deleted');--> statement-breakpoint
CREATE TRIGGER restore_journal AFTER INSERT ON public.contact_consents FOR EACH ROW
  WHEN (NEW.status = 'withdrawn' AND NEW.redacted_at IS NULL) EXECUTE FUNCTION public.restore_journal_trigger('consent_withdrawn');--> statement-breakpoint
CREATE TRIGGER restore_journal AFTER UPDATE OF status ON public.campaign_responses FOR EACH ROW
  WHEN (OLD.status <> 'erased' AND NEW.status = 'erased') EXECUTE FUNCTION public.restore_journal_trigger('connect_response_erased');--> statement-breakpoint
CREATE TRIGGER restore_journal AFTER INSERT ON public.campaign_response_consents FOR EACH ROW
  WHEN (NEW.status = 'withdrawn') EXECUTE FUNCTION public.restore_journal_trigger('connect_response_withdrawn');--> statement-breakpoint
CREATE TRIGGER restore_journal AFTER UPDATE OF state ON public.church_referrals FOR EACH ROW
  WHEN (OLD.state <> 'withdrawn' AND NEW.state = 'withdrawn') EXECUTE FUNCTION public.restore_journal_trigger('referral_withdrawn');--> statement-breakpoint
CREATE TRIGGER restore_journal_erased AFTER DELETE ON public.church_referrals FOR EACH ROW EXECUTE FUNCTION public.restore_journal_trigger('referral_erased');--> statement-breakpoint
CREATE TRIGGER restore_journal AFTER INSERT ON public.crm_contact_restrictions FOR EACH ROW EXECUTE FUNCTION public.restore_journal_trigger('contact_restricted');--> statement-breakpoint
CREATE TRIGGER restore_journal AFTER UPDATE OF state ON public.newsletter_subscriptions FOR EACH ROW
  WHEN (OLD.state IS DISTINCT FROM 'unsubscribed' AND NEW.state = 'unsubscribed') EXECUTE FUNCTION public.restore_journal_trigger('newsletter_list_unsubscribed');--> statement-breakpoint
CREATE TRIGGER restore_journal AFTER UPDATE OF suppressed ON public.newsletter_subscribers FOR EACH ROW
  WHEN (NOT OLD.suppressed AND NEW.suppressed) EXECUTE FUNCTION public.restore_journal_trigger('newsletter_blocked');--> statement-breakpoint
CREATE TRIGGER restore_journal_email_off AFTER UPDATE OF email_frequency ON public.community_memberships FOR EACH ROW
  WHEN (OLD.email_frequency IS DISTINCT FROM 'off' AND NEW.email_frequency = 'off') EXECUTE FUNCTION public.restore_journal_trigger('community_email_off');--> statement-breakpoint
CREATE TRIGGER restore_journal AFTER INSERT ON public.community_email_feedback FOR EACH ROW
  WHEN (NEW.outcome IN ('hard_bounce', 'complaint')) EXECUTE FUNCTION public.restore_journal_trigger('community_email_blocked');--> statement-breakpoint
CREATE TRIGGER restore_journal AFTER DELETE ON public.workspace_members FOR EACH ROW EXECUTE FUNCTION public.restore_journal_trigger('ministry_member_removed');--> statement-breakpoint
CREATE TRIGGER restore_journal AFTER UPDATE OF status ON public.community_memberships FOR EACH ROW
  WHEN (OLD.status = 'active' AND NEW.status IN ('left', 'removed')) EXECUTE FUNCTION public.restore_journal_trigger('community_member_removed');--> statement-breakpoint
CREATE TRIGGER restore_journal_banned AFTER UPDATE OF status ON public.community_memberships FOR EACH ROW
  WHEN (OLD.status <> 'banned' AND NEW.status = 'banned') EXECUTE FUNCTION public.restore_journal_trigger('community_member_banned');--> statement-breakpoint
CREATE TRIGGER restore_journal AFTER UPDATE OF deleted_at ON public.community_messages FOR EACH ROW
  WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL AND NEW.deleted_by = NEW.author_id) EXECUTE FUNCTION public.restore_journal_trigger('own_message_deleted');--> statement-breakpoint
CREATE TRIGGER restore_journal AFTER UPDATE OF deleted_at ON public.community_dm_messages FOR EACH ROW
  WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL AND NEW.deleted_by = NEW.author_id) EXECUTE FUNCTION public.restore_journal_trigger('own_message_deleted');--> statement-breakpoint
-- A new kind of "I deleted this" is one call in the migration that brings it. Replay reads the same registration from the trigger, so nothing
-- else changes. p_person holds the account, p_key tells that person's rows apart; both are ids.
CREATE FUNCTION public.restore_journal_own(p_table regclass, p_kind text, p_person text DEFAULT 'user_id', p_key text DEFAULT 'id') RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF p_kind !~ '^own_[a-z_]+_deleted$' THEN RAISE EXCEPTION 'restore journal: kind % is not an own-item kind', p_kind; END IF;
  -- One table per kind: replay keeps one table for each, so a second would never be cleaned. This also refuses own_message_deleted.
  IF EXISTS (SELECT FROM pg_catalog.pg_trigger t WHERE t.tgfoid = 'public.restore_journal_trigger()'::regprocedure
      AND pg_catalog.split_part(pg_catalog.encode(t.tgargs, 'escape'), '\000', 1) = p_kind) THEN
    RAISE EXCEPTION 'restore journal: kind % is already recorded', p_kind;
  END IF;
  IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid = p_table AND attname IN (p_person, p_key) AND NOT attisdropped) <> 2 THEN
    RAISE EXCEPTION 'restore journal: % has no % or %', p_table, p_person, p_key;
  END IF;
  EXECUTE pg_catalog.format('CREATE TRIGGER restore_journal AFTER DELETE ON %s FOR EACH ROW EXECUTE FUNCTION public.restore_journal_trigger(%L, %L, %L)', p_table, p_kind, p_person, p_key);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.restore_journal_own(regclass,text,text,text) FROM PUBLIC, harvest_app;--> statement-breakpoint
SELECT public.restore_journal_own('public.personal_notes', 'own_note_deleted');--> statement-breakpoint
SELECT public.restore_journal_own('public.personal_prayers', 'own_prayer_deleted');--> statement-breakpoint
-- A merge erases its source: say so for that one call.
DO $patch$
DECLARE signature constant text := 'public.merge_contacts_before_nl02(uuid,uuid,uuid)'; definition text;
  anchor constant text := 'PERFORM public.erase_contact(p_tenant, p_source);';
BEGIN
  definition := pg_catalog.pg_get_functiondef(signature::regprocedure);
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'expected one "%" in %', anchor, signature;
  END IF;
  EXECUTE pg_catalog.replace(definition, anchor,
    'PERFORM pg_catalog.set_config(''app.restore_merge_into'', p_target::text, true); ' || anchor || ' PERFORM pg_catalog.set_config(''app.restore_merge_into'', '''', true);');
END
$patch$;
--> statement-breakpoint
-- The owner policy above reads app.restore_journal, so every scope reset that clears the definer flags clears it too (the 0268 pattern).
DO $reset$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.photo_owner') || ',';
  addition constant text := quote_literal('app.restore_journal') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_catalog.pg_get_functiondef(signature::regprocedure);
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
      RAISE EXCEPTION 'expected one photo_owner anchor in %', signature;
    END IF;
    EXECUTE pg_catalog.replace(definition, anchor, anchor || addition);
  END LOOP;
END
$reset$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.blog_scope_clear() FROM PUBLIC, harvest_app;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.account_self_reset() FROM PUBLIC, harvest_app;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_definer_reset() FROM PUBLIC, harvest_app;
