CREATE TABLE "church_referral_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"referral_id" uuid,
	"actor_id" text,
	"liaison_user_id" text,
	"action" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "church_referral_audit_action" CHECK ("church_referral_audit"."action" in ('liaison_added','liaison_removed','consented','sent','disclosed','accepted','declined','withdrawn','expired','erased','spam','crm_requested','crm_added','subject_read'))
);
--> statement-breakpoint
CREATE TABLE "church_referral_invites" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sending_tenant" uuid NOT NULL,
	"receiving_tenant" uuid NOT NULL,
	"sender_user_id" text NOT NULL,
	"link_id" uuid NOT NULL,
	"sending_name" text NOT NULL,
	"receiving_name" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "church_referral_liaisons" (
	"tenant_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"assigned_by" text,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "church_referral_liaisons_tenant_id_user_id_pk" PRIMARY KEY("tenant_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "church_referral_limits" (
	"day" date NOT NULL,
	"scope" text NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "church_referral_limits_day_scope_pk" PRIMARY KEY("day","scope"),
	CONSTRAINT "church_referral_limit_count" CHECK ("church_referral_limits"."count" between 1 and 20)
);
--> statement-breakpoint
CREATE TABLE "church_referral_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"recipient_user_id" text NOT NULL,
	"referral_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "church_referral_notice_kind" CHECK ("church_referral_notices"."kind" in ('sent','accepted','declined','withdrawn'))
);
--> statement-breakpoint
CREATE TABLE "church_referral_pause" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"paused" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "church_referral_retention_status" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"last_run_at" timestamp with time zone NOT NULL,
	CONSTRAINT "church_referral_retention_singleton" CHECK ("church_referral_retention_status"."singleton")
);
--> statement-breakpoint
CREATE TABLE "church_referral_secrets" (
	"referral_id" uuid PRIMARY KEY NOT NULL,
	"subject_user_id" text,
	"envelope" jsonb NOT NULL,
	"request_hash" text NOT NULL,
	"invite_hash" text NOT NULL,
	"withdrawal_hash" text NOT NULL,
	"crm_consent_id" uuid,
	CONSTRAINT "church_referral_envelope" CHECK (jsonb_typeof("church_referral_secrets"."envelope") = 'object' and "church_referral_secrets"."envelope"->>'version' = '2' and pg_column_size("church_referral_secrets"."envelope") <= 16384)
);
--> statement-breakpoint
CREATE TABLE "church_referrals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sending_tenant" uuid NOT NULL,
	"receiving_tenant" uuid NOT NULL,
	"sender_user_id" text,
	"link_id" uuid NOT NULL,
	"state" text DEFAULT 'sent' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	CONSTRAINT "church_referral_distinct_churches" CHECK ("church_referrals"."sending_tenant" <> "church_referrals"."receiving_tenant"),
	CONSTRAINT "church_referral_state" CHECK ("church_referrals"."state" in ('sent','accepted','declined','expired','withdrawn')),
	CONSTRAINT "church_referral_lifetime" CHECK ("church_referrals"."expires_at" = "church_referrals"."sent_at" + interval '2160 hours' and "church_referrals"."version" >= 1),
	CONSTRAINT "church_referral_decision_shape" CHECK (("church_referrals"."state" = 'sent') = ("church_referrals"."decided_at" is null) and ("church_referrals"."state" <> 'accepted' or "church_referrals"."accepted_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "contact_consents" DROP CONSTRAINT "consent_purpose";--> statement-breakpoint
ALTER TABLE "contact_consents" DROP CONSTRAINT "consent_notice_version";--> statement-breakpoint
ALTER TABLE "church_referral_audit" ADD CONSTRAINT "church_referral_audit_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_referral_audit" ADD CONSTRAINT "church_referral_audit_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_referral_audit" ADD CONSTRAINT "church_referral_audit_liaison_user_id_users_id_fk" FOREIGN KEY ("liaison_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_referral_invites" ADD CONSTRAINT "church_referral_invites_sending_tenant_workspaces_tenant_id_fk" FOREIGN KEY ("sending_tenant") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_referral_invites" ADD CONSTRAINT "church_referral_invites_receiving_tenant_workspaces_tenant_id_fk" FOREIGN KEY ("receiving_tenant") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_referral_invites" ADD CONSTRAINT "church_referral_invites_sender_user_id_users_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_referral_liaisons" ADD CONSTRAINT "church_referral_liaisons_assigned_by_users_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_referral_liaisons" ADD CONSTRAINT "church_referral_liaison_member_fk" FOREIGN KEY ("tenant_id","user_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_referral_notices" ADD CONSTRAINT "church_referral_notices_referral_id_church_referrals_id_fk" FOREIGN KEY ("referral_id") REFERENCES "public"."church_referrals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_referral_notices" ADD CONSTRAINT "church_referral_notice_member_fk" FOREIGN KEY ("tenant_id","recipient_user_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_referral_pause" ADD CONSTRAINT "church_referral_pause_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_referral_secrets" ADD CONSTRAINT "church_referral_secrets_referral_id_church_referrals_id_fk" FOREIGN KEY ("referral_id") REFERENCES "public"."church_referrals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_referral_secrets" ADD CONSTRAINT "church_referral_secrets_subject_user_id_users_id_fk" FOREIGN KEY ("subject_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_referrals" ADD CONSTRAINT "church_referrals_sending_tenant_workspaces_tenant_id_fk" FOREIGN KEY ("sending_tenant") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_referrals" ADD CONSTRAINT "church_referrals_receiving_tenant_workspaces_tenant_id_fk" FOREIGN KEY ("receiving_tenant") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_referrals" ADD CONSTRAINT "church_referrals_sender_user_id_users_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "church_referral_audit_expiry" ON "church_referral_audit" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "church_referral_audit_referral" ON "church_referral_audit" USING btree ("referral_id");--> statement-breakpoint
CREATE INDEX "church_referral_invite_expiry" ON "church_referral_invites" USING btree ("expires_at","id");--> statement-breakpoint
CREATE INDEX "church_referral_notice_recipient" ON "church_referral_notices" USING btree ("tenant_id","recipient_user_id","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "church_referral_notice_referral" ON "church_referral_notices" USING btree ("referral_id");--> statement-breakpoint
CREATE INDEX "church_referral_subject" ON "church_referral_secrets" USING btree ("subject_user_id","referral_id");--> statement-breakpoint
CREATE INDEX "church_referral_crm_consent" ON "church_referral_secrets" USING btree ("crm_consent_id") WHERE "church_referral_secrets"."crm_consent_id" is not null;--> statement-breakpoint
CREATE INDEX "church_referral_inbox" ON "church_referrals" USING btree ("receiving_tenant","sent_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "church_referral_outbox" ON "church_referrals" USING btree ("sending_tenant","sent_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "church_referral_expiry" ON "church_referrals" USING btree ("expires_at","id");--> statement-breakpoint
CREATE INDEX "church_referral_open_link" ON "church_referrals" USING btree ("link_id") WHERE "church_referrals"."state" = 'sent';--> statement-breakpoint
ALTER TABLE "contact_consents" ADD CONSTRAINT "consent_purpose" CHECK ("contact_consents"."purpose" in ('marketing', 'outreach_follow_up', 'event_administration', 'account_communications', 'legacy_unspecified', 'messaging', 'form_follow_up', 'newsletter', 'church_referral_follow_up'));--> statement-breakpoint
ALTER TABLE "contact_consents" ADD CONSTRAINT "consent_notice_version" CHECK ("contact_consents"."notice_version" in ('notice-v1', 'legacy-unversioned', 'connect-immutable', 'subject-withdrawal', 'newsletter-subject-v1', 'ad-lead-form-v1', 'church-referral-v1'));--> statement-breakpoint
-- These transaction-local settings confer privileges only to the definer owner. The scoped
-- functions restore prior values on success, refusal and exception.
DO $$
DECLARE signature text; definition text; relation_name text;
  anchor constant text := quote_literal('app.live_heartbeat_purge') || ',';
  addition constant text := quote_literal('app.church_referral') || ',' || quote_literal('app.church_referral_crm') || ',';
  scope constant text := 'current_setting(''app.church_referral'', true) = ''on''';
  crm_scope constant text := 'tenant_id = nullif(current_setting(''app.church_referral_crm'', true), '''')::uuid';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_get_functiondef(signature::regprocedure);
    IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN
      RAISE EXCEPTION 'HC-18: expected one scope anchor in %', signature;
    END IF;
    EXECUTE replace(definition, anchor, anchor || addition);
  END LOOP;
  FOREACH relation_name IN ARRAY ARRAY['church_referral_liaisons','church_referral_invites','church_referrals',
    'church_referral_secrets','church_referral_notices','church_referral_audit','church_referral_pause','church_referral_limits','church_referral_retention_status'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation_name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', relation_name);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, harvest_app', relation_name);
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM harvest_worker', relation_name);
    END IF;
    EXECUTE format('CREATE POLICY referral_definer ON public.%I TO %I USING (%s) WITH CHECK (%s)', relation_name, current_user, scope, scope);
  END LOOP;
  FOREACH relation_name IN ARRAY ARRAY['workspace_members','workspace_member_access','church_network_links',
    'church_directory_entries','ministry_profiles','ministry_profile_fields','workspaces'] LOOP
    EXECUTE format('CREATE POLICY referral_read ON public.%I FOR SELECT TO %I USING (%s)', relation_name, current_user, scope);
    EXECUTE format('CREATE POLICY referral_lock ON public.%I FOR UPDATE TO %I USING (%s) WITH CHECK (false)', relation_name, current_user, scope);
  END LOOP;
  FOREACH relation_name IN ARRAY ARRAY['contacts','contact_identifiers'] LOOP
    EXECUTE format('CREATE POLICY referral_crm_read ON public.%I FOR SELECT TO %I USING (%s)', relation_name, current_user, crm_scope);
    EXECUTE format('CREATE POLICY referral_crm_lock ON public.%I FOR UPDATE TO %I USING (%s) WITH CHECK (false)', relation_name, current_user, crm_scope);
    EXECUTE format('CREATE POLICY referral_crm_insert ON public.%I FOR INSERT TO %I WITH CHECK (%s)', relation_name, current_user, crm_scope);
  END LOOP;
  EXECUTE format($policy$CREATE POLICY referral_crm_consent_read ON public.contact_consents FOR SELECT TO %I
    USING (%s AND purpose = 'church_referral_follow_up')$policy$, current_user, crm_scope);
  EXECUTE format($policy$CREATE POLICY referral_crm_consent_lock ON public.contact_consents FOR UPDATE TO %I
    USING (%s AND purpose = 'church_referral_follow_up') WITH CHECK (false)$policy$, current_user, crm_scope);
  EXECUTE format($policy$CREATE POLICY referral_crm_consent ON public.contact_consents FOR INSERT TO %I
    WITH CHECK (%s AND purpose = 'church_referral_follow_up' AND notice_version = 'church-referral-v1')$policy$, current_user, crm_scope);
END $$;
--> statement-breakpoint
-- Referral staff: owners, admins, members and collaborators with Connect manage access, through access_role.
-- access_role reads a collaborator's grant only for the tenant in app.tenant_id, so the check sets it for the
-- tenant being asked about and restores the caller's value on every exit. The membership and Connect grant rows
-- stay share-locked so a role or access change cannot race the operation that relies on them.
CREATE FUNCTION public.church_referral_staff(p_tenant uuid, p_user text) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE role text; eligible boolean;
DECLARE prior_tenant text := current_setting('app.tenant_id', true);
BEGIN
  IF p_tenant IS NULL OR p_user IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  SELECT m.role_id INTO role FROM public.workspace_members m
    WHERE m.tenant_id = p_tenant AND m.user_id = p_user FOR SHARE;
  PERFORM 1 FROM public.workspace_member_access WHERE tenant_id = p_tenant AND user_id = p_user AND area = 'connect' FOR SHARE;
  eligible := public.access_role(p_tenant, p_user, 'connect', role) IN ('owner','admin','member');
  PERFORM set_config('app.tenant_id', coalesce(prior_tenant, ''), true);
  RETURN coalesce(eligible, false);
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.tenant_id', coalesce(prior_tenant, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.church_referral_sender(p_tenant uuid, p_user text) RETURNS boolean
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.church_referral_staff(p_tenant, p_user)
$$;
--> statement-breakpoint
-- A liaison must still hold referral staff access: narrowing a liaison's Connect access ends eligibility at once.
CREATE FUNCTION public.church_referral_liaison(p_tenant uuid, p_user text) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM 1 FROM public.church_referral_liaisons l WHERE l.tenant_id = p_tenant AND l.user_id = p_user FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  RETURN public.church_referral_staff(p_tenant, p_user);
END $$;
--> statement-breakpoint
-- Serialise against unlink and verification changes before locking a pending referral. The change
-- triggers hold these same rows before withdrawing, so acceptance cannot race a revoked destination.
CREATE FUNCTION public.church_referral_connection(p_sender uuid, p_receiver uuid, p_link uuid) RETURNS uuid
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE link uuid;
BEGIN
  SELECT id INTO link FROM public.church_network_links
    WHERE ((parent_id = p_sender AND child_id = p_receiver) OR (parent_id = p_receiver AND child_id = p_sender))
      AND (p_link IS NULL OR id = p_link) AND accepted_at IS NOT NULL AND unlinked_at IS NULL
    ORDER BY id LIMIT 1 FOR SHARE;
  IF link IS NULL THEN RETURN NULL; END IF;
  PERFORM 1 FROM public.church_directory_entries
    WHERE tenant_id = p_receiver AND opted_in AND verified_at IS NOT NULL FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN link;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.church_referral_public_name(p_tenant uuid) RETURNS text
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  SELECT nullif(left(trim(f.value #>> '{}'), 150), '')
    FROM public.ministry_profiles p JOIN public.ministry_profile_fields f USING (tenant_id)
    WHERE p.tenant_id = p_tenant AND p.published AND f.field = 'name' AND f.visibility = 'public'
    FOR SHARE OF p, f
$$;
--> statement-breakpoint
CREATE FUNCTION public.church_referral_liaison_settings(p_tenant uuid, p_users text[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
DECLARE answer jsonb;
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  <<operation>>
  BEGIN
    -- Same ordering for the two settings writers. Locks on membership also protect the staff role.
    IF p_users IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtextextended('referral-liaisons:' || p_tenant, 0)); END IF;
    PERFORM 1 FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor
      AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner','admin') FOR SHARE;
    IF NOT FOUND THEN answer := NULL; EXIT operation; END IF;
    IF p_users IS NOT NULL THEN
      IF cardinality(p_users) > 25 OR array_position(p_users, NULL) IS NOT NULL THEN answer := NULL; EXIT operation; END IF;
      IF (SELECT count(*) FROM (SELECT DISTINCT u FROM unnest(p_users) u ORDER BY u) d
        WHERE public.church_referral_staff(p_tenant, d.u)) <> cardinality(p_users) THEN
        answer := jsonb_build_object('error', 'invalid_liaisons'); EXIT operation;
      END IF;
      WITH removed AS (
        DELETE FROM public.church_referral_liaisons WHERE tenant_id = p_tenant AND NOT (user_id = ANY(p_users)) RETURNING user_id
      ) INSERT INTO public.church_referral_audit(tenant_id, actor_id, liaison_user_id, action)
        SELECT p_tenant, actor, user_id, 'liaison_removed' FROM removed;
      WITH added AS (
        INSERT INTO public.church_referral_liaisons(tenant_id, user_id, assigned_by)
        SELECT p_tenant, u, actor FROM unnest(p_users) u ON CONFLICT DO NOTHING RETURNING user_id
      ) INSERT INTO public.church_referral_audit(tenant_id, actor_id, liaison_user_id, action)
        SELECT p_tenant, actor, user_id, 'liaison_added' FROM added;
    END IF;
    answer := (SELECT coalesce(jsonb_agg(jsonb_build_object('userId', l.user_id, 'assignedAt', l.assigned_at) ORDER BY l.user_id), '[]')
      FROM public.church_referral_liaisons l
      WHERE l.tenant_id = p_tenant AND public.church_referral_staff(l.tenant_id, l.user_id)); EXIT operation;
  END operation;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN answer;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.church_referral_destinations(p_tenant uuid, p_after uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
DECLARE answer jsonb;
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  <<operation>>
  BEGIN
    IF NOT public.church_referral_sender(p_tenant, actor) THEN answer := NULL; EXIT operation; END IF;
    IF EXISTS (SELECT FROM public.church_referral_pause WHERE tenant_id = p_tenant AND paused)
      OR public.church_referral_public_name(p_tenant) IS NULL THEN answer := '[]'; EXIT operation; END IF;
    answer := (SELECT coalesce(jsonb_agg(jsonb_build_object('tenantId', d.tenant_id, 'name', d.name) ORDER BY d.tenant_id), '[]')
      FROM (
        SELECT e.tenant_id, nullif(left(trim(f.value #>> '{}'), 150), '') AS name
        FROM public.church_directory_entries e
        JOIN public.ministry_profiles p USING (tenant_id)
        JOIN public.ministry_profile_fields f USING (tenant_id)
        WHERE e.tenant_id <> p_tenant AND (p_after IS NULL OR e.tenant_id > p_after)
          AND e.opted_in AND e.verified_at IS NOT NULL AND p.published
          AND f.field = 'name' AND f.visibility = 'public' AND nullif(trim(f.value #>> '{}'), '') IS NOT NULL
          AND EXISTS (SELECT FROM public.church_network_links n WHERE n.accepted_at IS NOT NULL AND n.unlinked_at IS NULL
            AND ((n.parent_id = p_tenant AND n.child_id = e.tenant_id) OR (n.child_id = p_tenant AND n.parent_id = e.tenant_id)))
          AND EXISTS (SELECT FROM public.church_referral_liaisons l
            WHERE l.tenant_id = e.tenant_id AND public.church_referral_staff(l.tenant_id, l.user_id))
        ORDER BY e.tenant_id LIMIT 51
      ) d); EXIT operation;
  END operation;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN answer;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
-- A counter never decrements on early deletion. The caller rolls back all increments if any scope is full.
CREATE FUNCTION public.church_referral_rate(p_day date, p_scope text, p_limit integer) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO public.church_referral_limits(day, scope, count) VALUES (p_day, p_scope, 1)
    ON CONFLICT (day, scope) DO UPDATE SET count = church_referral_limits.count + 1
    WHERE church_referral_limits.count < p_limit;
  IF NOT FOUND THEN RAISE EXCEPTION 'referral rate exceeded' USING ERRCODE = 'P0429'; END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.church_referral_invite(p_sender uuid, p_receiver uuid, p_id uuid, p_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
DECLARE linked uuid; sending_name text; receiving_name text;
DECLARE deadline timestamptz := clock_timestamp() + interval '15 minutes';
DECLARE answer jsonb;
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  <<operation>>
  BEGIN
    IF p_sender IS NULL OR p_receiver IS NULL OR p_sender = p_receiver OR p_id IS NULL
      OR p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' THEN answer := NULL; EXIT operation; END IF;
    IF NOT public.church_referral_sender(p_sender, actor) THEN answer := NULL; EXIT operation; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('referral-send:' || p_sender, 0));
    IF EXISTS (SELECT FROM public.church_referral_pause WHERE tenant_id = p_sender AND paused) THEN answer := NULL; EXIT operation; END IF;
    linked := public.church_referral_connection(p_sender, p_receiver, NULL);
    IF linked IS NULL THEN answer := NULL; EXIT operation; END IF;
    PERFORM 1 FROM public.church_referral_liaisons l
      WHERE l.tenant_id = p_receiver AND public.church_referral_staff(l.tenant_id, l.user_id) FOR SHARE OF l;
    IF NOT FOUND THEN answer := NULL; EXIT operation; END IF;
    sending_name := public.church_referral_public_name(p_sender);
    receiving_name := public.church_referral_public_name(p_receiver);
    IF sending_name IS NULL OR receiving_name IS NULL THEN answer := NULL; EXIT operation; END IF;
    PERFORM public.church_referral_rate((clock_timestamp() AT TIME ZONE 'UTC')::date, 'invite:' || p_sender, 20);
    INSERT INTO public.church_referral_invites(id, sending_tenant, receiving_tenant, sender_user_id, link_id, sending_name,
      receiving_name, token_hash, expires_at)
      VALUES (p_id, p_sender, p_receiver, actor, linked, sending_name, receiving_name, p_hash, deadline);
    answer := jsonb_build_object('sendingName', sending_name, 'receivingName', receiving_name, 'receivingTenant', p_receiver, 'expiresAt', deadline); EXIT operation;
  END operation;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN answer;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.church_referral_quote(p_id uuid, p_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE answer jsonb;
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  <<operation>>
  BEGIN
    answer := (
    SELECT jsonb_build_object('sendingName', i.sending_name, 'receivingName', i.receiving_name, 'receivingTenant', i.receiving_tenant, 'expiresAt', i.expires_at)
    FROM public.church_referral_invites i JOIN public.users u ON u.id = nullif(current_setting('app.user_id', true), '')
    WHERE i.id = p_id AND i.token_hash = p_hash AND i.expires_at > clock_timestamp()
      AND u.email_verified AND u.email LIKE '%@example.invalid'

    ); EXIT operation;
  END operation;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN answer;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.church_referral_status(r public.church_referrals) RETURNS jsonb
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('id', r.id, 'state', r.state, 'version', r.version, 'sentAt', r.sent_at,
    'expiresAt', r.expires_at, 'decidedAt', r.decided_at, 'acceptedAt', r.accepted_at,
    'responsibleTenant', CASE WHEN r.accepted_at IS NULL THEN r.sending_tenant ELSE r.receiving_tenant END)
$$;
--> statement-breakpoint
CREATE FUNCTION public.church_referral_send(p_id uuid, p_invite_hash text, p_request_hash text, p_withdrawal_hash text,
  p_method text, p_sending_name text, p_receiving_name text, p_version text, p_envelope jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
DECLARE i public.church_referral_invites; r public.church_referrals; s public.church_referral_secrets;
DECLARE stamp timestamptz; day date;
DECLARE answer jsonb;
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  <<operation>>
  BEGIN
    IF actor IS NULL OR p_method IS NULL OR p_method NOT IN ('device','verbal') OR p_version IS DISTINCT FROM 'church-referral-v1'
      OR p_invite_hash IS NULL OR p_request_hash IS NULL OR p_request_hash !~ '^[a-f0-9]{64}$'
      OR p_withdrawal_hash IS NULL OR p_withdrawal_hash !~ '^[a-f0-9]{64}$' THEN answer := NULL; EXIT operation; END IF;
    IF p_method = 'device' THEN
      PERFORM 1 FROM public.users WHERE id = actor AND email_verified AND email LIKE '%@example.invalid' FOR SHARE;
      IF NOT FOUND THEN answer := NULL; EXIT operation; END IF;
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('referral-invite:' || p_id, 0));
    SELECT * INTO i FROM public.church_referral_invites WHERE id = p_id AND token_hash = p_invite_hash;
    IF NOT FOUND THEN
      SELECT * INTO r FROM public.church_referrals WHERE id = p_id AND expires_at > clock_timestamp() FOR SHARE;
      IF NOT FOUND THEN answer := NULL; EXIT operation; END IF;
      SELECT * INTO s FROM public.church_referral_secrets WHERE referral_id = p_id AND invite_hash = p_invite_hash;
      IF NOT FOUND OR (CASE WHEN p_method = 'device' THEN s.subject_user_id = actor ELSE
        s.subject_user_id IS NULL AND r.sender_user_id = actor AND public.church_referral_sender(r.sending_tenant, actor) END)
        IS DISTINCT FROM true THEN answer := NULL; EXIT operation; END IF;
      IF s.request_hash IS DISTINCT FROM p_request_hash THEN answer := jsonb_build_object('error', 'conflict'); EXIT operation; END IF;
      answer := public.church_referral_status(r); EXIT operation;
    END IF;
    IF (p_method = 'verbal' AND actor IS DISTINCT FROM i.sender_user_id)
      OR NOT public.church_referral_sender(i.sending_tenant, i.sender_user_id) THEN answer := NULL; EXIT operation; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('referral-send:' || i.sending_tenant, 0));
    IF EXISTS (SELECT FROM public.church_referral_pause WHERE tenant_id = i.sending_tenant AND paused)
      OR public.church_referral_connection(i.sending_tenant, i.receiving_tenant, i.link_id) IS NULL THEN answer := NULL; EXIT operation; END IF;
    PERFORM 1 FROM public.church_referral_liaisons l
      WHERE l.tenant_id = i.receiving_tenant AND public.church_referral_staff(l.tenant_id, l.user_id) FOR SHARE OF l;
    IF NOT FOUND THEN answer := NULL; EXIT operation; END IF;
    IF i.sending_name IS DISTINCT FROM p_sending_name OR i.receiving_name IS DISTINCT FROM p_receiving_name
      OR i.sending_name IS DISTINCT FROM public.church_referral_public_name(i.sending_tenant)
      OR i.receiving_name IS DISTINCT FROM public.church_referral_public_name(i.receiving_tenant)
      THEN answer := jsonb_build_object('error', 'consent_changed'); EXIT operation; END IF;
    stamp := clock_timestamp();
    IF i.expires_at <= stamp OR p_envelope->>'binding' IS DISTINCT FROM ('referral:' || i.receiving_tenant || ':' || p_id)
      THEN answer := NULL; EXIT operation; END IF;
    day := (stamp AT TIME ZONE 'UTC')::date;
    PERFORM public.church_referral_rate(day, 'sender:' || i.sending_tenant, 20);
    PERFORM public.church_referral_rate(day, 'actor:' || i.sending_tenant || ':' || encode(sha256(convert_to(i.sender_user_id, 'UTF8')), 'hex'), 20);
    IF p_method = 'device' THEN
      PERFORM public.church_referral_rate(day, 'subject:' || encode(sha256(convert_to(actor, 'UTF8')), 'hex'), 5);
    END IF;
    PERFORM public.church_referral_rate(day, 'destination:' || i.receiving_tenant, 20);
    DELETE FROM public.church_referral_invites WHERE id = p_id AND token_hash = p_invite_hash;
    IF NOT FOUND THEN answer := NULL; EXIT operation; END IF;
    INSERT INTO public.church_referrals(id, sending_tenant, receiving_tenant, sender_user_id, link_id, sent_at, expires_at)
      VALUES (p_id, i.sending_tenant, i.receiving_tenant, i.sender_user_id, i.link_id, stamp, stamp + interval '2160 hours') RETURNING * INTO r;
    INSERT INTO public.church_referral_secrets(referral_id, subject_user_id, envelope, request_hash, invite_hash, withdrawal_hash)
      VALUES (p_id, CASE WHEN p_method = 'device' THEN actor END, p_envelope, p_request_hash, p_invite_hash, p_withdrawal_hash);
    INSERT INTO public.church_referral_audit(tenant_id, referral_id, actor_id, action)
      VALUES (r.sending_tenant, r.id, actor, 'consented'), (r.sending_tenant, r.id, i.sender_user_id, 'sent');
    INSERT INTO public.church_referral_notices(tenant_id, recipient_user_id, referral_id, kind)
      SELECT l.tenant_id, l.user_id, r.id, 'sent' FROM public.church_referral_liaisons l
        WHERE l.tenant_id = r.receiving_tenant AND public.church_referral_staff(l.tenant_id, l.user_id);
    answer := public.church_referral_status(r); EXIT operation;
  END operation;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN answer;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.church_referral_notice(r public.church_referrals, p_kind text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO public.church_referral_notices(tenant_id, recipient_user_id, referral_id, kind)
    SELECT r.sending_tenant, m.user_id, r.id, p_kind FROM public.workspace_members m
    WHERE m.tenant_id = r.sending_tenant AND m.user_id = r.sender_user_id
$$;
--> statement-breakpoint
CREATE FUNCTION public.church_referral_withdraw_locked(r public.church_referrals, p_actor text) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE s public.church_referral_secrets; consent public.contact_consents;
DECLARE answer jsonb;
DECLARE prior_crm text := current_setting('app.church_referral_crm', true);
BEGIN
  PERFORM set_config('app.church_referral_crm', '', true);
  <<operation>>
  BEGIN
    SELECT * INTO s FROM public.church_referral_secrets WHERE referral_id = r.id;
    IF s.crm_consent_id IS NOT NULL THEN
      PERFORM set_config('app.church_referral_crm', r.receiving_tenant::text, true);
      SELECT * INTO consent FROM public.contact_consents WHERE tenant_id = r.receiving_tenant AND id = s.crm_consent_id
        AND redacted_at IS NULL FOR SHARE;
      IF FOUND THEN
        INSERT INTO public.contact_consents(tenant_id, contact_id, channel, purpose, notice_version, status, source, evidence, occurred_at)
        VALUES (r.receiving_tenant, consent.contact_id, consent.channel, 'church_referral_follow_up', 'church-referral-v1',
          'withdrawn', consent.source, 'Referral consent withdrawn', clock_timestamp());
      END IF;
    END IF;
    UPDATE public.church_referrals SET state = 'withdrawn', version = version + 1, decided_at = clock_timestamp()
      WHERE id = r.id RETURNING * INTO r;
    DELETE FROM public.church_referral_secrets WHERE referral_id = r.id;
    DELETE FROM public.church_referral_notices WHERE referral_id = r.id AND kind = 'sent';
    UPDATE public.church_referral_audit SET actor_id = NULL
      WHERE referral_id = r.id AND actor_id = s.subject_user_id AND action IN ('consented','subject_read');
    INSERT INTO public.church_referral_audit(tenant_id, referral_id, actor_id, action)
      VALUES (r.sending_tenant, r.id, CASE WHEN p_actor IS DISTINCT FROM s.subject_user_id THEN p_actor END, 'withdrawn');
    PERFORM public.church_referral_notice(r, 'withdrawn');
    INSERT INTO public.church_referral_notices(tenant_id, recipient_user_id, referral_id, kind)
      SELECT l.tenant_id, l.user_id, r.id, 'withdrawn' FROM public.church_referral_liaisons l
      WHERE l.tenant_id = r.receiving_tenant AND public.church_referral_staff(l.tenant_id, l.user_id);
    answer := public.church_referral_status(r); EXIT operation;
  END operation;
  PERFORM set_config('app.church_referral_crm', coalesce(prior_crm, ''), true);
  RETURN answer;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral_crm', coalesce(prior_crm, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.church_referral_destination_lost() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE link uuid; receiver uuid; r public.church_referrals;
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  IF TG_TABLE_NAME = 'church_network_links' THEN link := OLD.id;
  ELSE receiver := OLD.tenant_id;
  END IF;
  FOR r IN SELECT * FROM public.church_referrals
    WHERE state = 'sent' AND expires_at > clock_timestamp() AND (link_id = link OR receiving_tenant = receiver)
    ORDER BY id FOR UPDATE LOOP
    PERFORM public.church_referral_withdraw_locked(r, NULL);
  END LOOP;
  DELETE FROM public.church_referral_invites WHERE link_id = link OR receiving_tenant = receiver;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
CREATE TRIGGER church_referral_unlink AFTER UPDATE OF unlinked_at ON public.church_network_links
  FOR EACH ROW WHEN (OLD.unlinked_at IS NULL AND NEW.unlinked_at IS NOT NULL) EXECUTE FUNCTION public.church_referral_destination_lost();
CREATE TRIGGER church_referral_link_deleted AFTER DELETE ON public.church_network_links
  FOR EACH ROW EXECUTE FUNCTION public.church_referral_destination_lost();
CREATE TRIGGER church_referral_unverified AFTER UPDATE OF opted_in, verified_at ON public.church_directory_entries
  FOR EACH ROW WHEN (OLD.opted_in AND OLD.verified_at IS NOT NULL AND (NOT NEW.opted_in OR NEW.verified_at IS NULL))
  EXECUTE FUNCTION public.church_referral_destination_lost();
CREATE TRIGGER church_referral_listing_deleted AFTER DELETE ON public.church_directory_entries
  FOR EACH ROW EXECUTE FUNCTION public.church_referral_destination_lost();
CREATE TRIGGER church_referral_unpublished AFTER UPDATE OF published ON public.ministry_profiles
  FOR EACH ROW WHEN (OLD.published AND NOT NEW.published) EXECUTE FUNCTION public.church_referral_destination_lost();
--> statement-breakpoint
CREATE FUNCTION public.church_referral_list(p_tenant uuid, p_side text, p_before timestamptz, p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
DECLARE answer jsonb;
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  <<operation>>
  BEGIN
    IF p_side = 'inbox' THEN
      IF NOT public.church_referral_liaison(p_tenant, actor) THEN answer := NULL; EXIT operation; END IF;
    ELSIF p_side = 'outbox' THEN
      IF NOT public.church_referral_sender(p_tenant, actor) THEN answer := NULL; EXIT operation; END IF;
    ELSE answer := NULL; EXIT operation;
    END IF;
    answer := (SELECT coalesce(jsonb_agg(public.church_referral_status(q.referral) ORDER BY q.sent_at DESC, q.id DESC), '[]')
      FROM (
        SELECT r AS referral, r.sent_at, r.id FROM public.church_referrals r
        WHERE (CASE WHEN p_side = 'inbox' THEN r.receiving_tenant ELSE r.sending_tenant END) = p_tenant
          AND r.expires_at > clock_timestamp() AND (p_before IS NULL OR (r.sent_at, r.id) < (p_before, p_id))
        ORDER BY r.sent_at DESC, r.id DESC LIMIT 51
      ) q); EXIT operation;
  END operation;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN answer;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.church_referral_notifications(p_tenant uuid, p_notice uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
DECLARE answer jsonb;
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  <<operation>>
  BEGIN
    PERFORM 1 FROM public.workspace_members WHERE tenant_id = p_tenant AND user_id = actor FOR SHARE;
    IF NOT FOUND THEN answer := NULL; EXIT operation; END IF;
    IF p_notice IS NOT NULL THEN
      UPDATE public.church_referral_notices n SET read_at = coalesce(n.read_at, clock_timestamp())
        FROM public.church_referrals r WHERE n.tenant_id = p_tenant AND n.recipient_user_id = actor AND n.id = p_notice
          AND r.id = n.referral_id AND r.expires_at > clock_timestamp()
          AND (r.sending_tenant = p_tenant OR public.church_referral_liaison(p_tenant, actor));
      IF NOT FOUND THEN answer := NULL; EXIT operation; END IF;
      answer := jsonb_build_object('read', true); EXIT operation;
    END IF;
    answer := (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q."createdAt" DESC, q.id), '[]')
      FROM (SELECT n.id, n.referral_id AS "referralId", n.kind, n.created_at AS "createdAt", n.read_at AS "readAt"
        FROM public.church_referral_notices n JOIN public.church_referrals r ON r.id = n.referral_id
        WHERE n.tenant_id = p_tenant AND n.recipient_user_id = actor AND r.expires_at > clock_timestamp()
          AND (r.sending_tenant = p_tenant OR public.church_referral_liaison(p_tenant, actor))
        ORDER BY n.created_at DESC, n.id LIMIT 100) q); EXIT operation;
  END operation;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN answer;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.church_referral_action(p_tenant uuid, p_id uuid, p_action text, p_version integer, p_add boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
DECLARE r public.church_referrals; s public.church_referral_secrets; recipient boolean; target text;
DECLARE answer jsonb;
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  <<operation>>
  BEGIN
    IF p_action IS NULL OR p_action NOT IN ('read','accept','decline','withdraw','spam') THEN answer := NULL; EXIT operation; END IF;
    recipient := p_action <> 'withdraw';
    IF recipient THEN
      IF NOT public.church_referral_liaison(p_tenant, actor) THEN answer := NULL; EXIT operation; END IF;
    ELSIF NOT public.church_referral_sender(p_tenant, actor) THEN answer := NULL; EXIT operation;
    END IF;
    SELECT * INTO r FROM public.church_referrals WHERE id = p_id
      AND (CASE WHEN recipient THEN receiving_tenant ELSE sending_tenant END) = p_tenant;
    IF NOT FOUND OR r.expires_at <= clock_timestamp() THEN answer := NULL; EXIT operation; END IF;
    IF r.state = 'sent' AND p_action IN ('read','accept','decline','spam') AND
      (public.church_referral_connection(r.sending_tenant, r.receiving_tenant, r.link_id) IS NULL
        OR public.church_referral_public_name(r.receiving_tenant) IS NULL) THEN answer := NULL; EXIT operation; END IF;

    SELECT * INTO r FROM public.church_referrals WHERE id = p_id FOR UPDATE;
    IF NOT FOUND OR r.expires_at <= clock_timestamp() THEN answer := NULL; EXIT operation; END IF;
    IF p_action = 'read' THEN
      -- Data minimisation (founder, 10 Dec 2026): after a decline the receiving church can no longer open the referral.
      IF r.state NOT IN ('sent','accepted') THEN answer := NULL; EXIT operation; END IF;
      SELECT * INTO s FROM public.church_referral_secrets WHERE referral_id = r.id;
      IF NOT FOUND THEN answer := NULL; EXIT operation; END IF;
      INSERT INTO public.church_referral_audit(tenant_id, referral_id, actor_id, action) VALUES (p_tenant, r.id, actor, 'disclosed');
      answer := public.church_referral_status(r) || jsonb_build_object('envelope', s.envelope, 'bindingTenant', r.receiving_tenant); EXIT operation;
    END IF;
    IF p_action = 'spam' THEN
      IF r.state NOT IN ('sent','accepted','declined') THEN answer := NULL; EXIT operation; END IF;
      IF NOT EXISTS (SELECT FROM public.church_referral_audit WHERE referral_id = r.id AND action = 'spam') THEN
        INSERT INTO public.church_referral_audit(tenant_id, referral_id, actor_id, action) VALUES (p_tenant, r.id, actor, 'spam');
      END IF;
      answer := jsonb_build_object('reported', true); EXIT operation;
    END IF;

    target := CASE p_action WHEN 'accept' THEN 'accepted' WHEN 'decline' THEN 'declined' ELSE 'withdrawn' END;
    IF r.state = target AND p_version = r.version - 1 AND EXISTS (
      SELECT FROM public.church_referral_audit WHERE referral_id = r.id AND action = target AND actor_id = actor
    ) THEN
      IF p_action = 'accept' AND p_add IS DISTINCT FROM EXISTS (
        SELECT FROM public.church_referral_secrets WHERE referral_id = r.id AND crm_consent_id IS NOT NULL
      ) THEN answer := jsonb_build_object('error', 'conflict'); EXIT operation; END IF;
      answer := public.church_referral_status(r); EXIT operation;
    END IF;
    IF r.state <> 'sent' OR p_version IS DISTINCT FROM r.version THEN answer := jsonb_build_object('error', 'conflict'); EXIT operation; END IF;
    IF p_action = 'withdraw' THEN answer := public.church_referral_withdraw_locked(r, actor); EXIT operation; END IF;

    UPDATE public.church_referrals SET state = target, version = version + 1, decided_at = clock_timestamp(),
      accepted_at = CASE WHEN target = 'accepted' THEN clock_timestamp() END
      WHERE id = r.id RETURNING * INTO r;
    INSERT INTO public.church_referral_audit(tenant_id, referral_id, actor_id, action) VALUES (p_tenant, r.id, actor, target);
    DELETE FROM public.church_referral_notices WHERE referral_id = r.id AND kind = 'sent';
    PERFORM public.church_referral_notice(r, target);
    IF p_action = 'accept' AND p_add THEN
      SELECT * INTO STRICT s FROM public.church_referral_secrets WHERE referral_id = r.id;
      INSERT INTO public.church_referral_audit(tenant_id, referral_id, actor_id, action) VALUES (p_tenant, r.id, actor, 'disclosed'), (p_tenant, r.id, actor, 'crm_requested');
      answer := public.church_referral_status(r) || jsonb_build_object('envelope', s.envelope, 'bindingTenant', r.receiving_tenant); EXIT operation;
    END IF;
    answer := public.church_referral_status(r); EXIT operation;
  END operation;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN answer;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
-- Called in the same transaction as accepting with a CRM copy. Bind the write to that exact
-- decision and liaison. Identifier normalization, encryption and lookup fingerprints use the CRM contract.
CREATE FUNCTION public.church_referral_add_crm(p_tenant uuid, p_id uuid, p_contact uuid, p_identifier uuid,
  p_name text, p_kind text, p_source text, p_fingerprints text[], p_search text, p_envelope jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
DECLARE r public.church_referrals; contact uuid; matched uuid[]; channel text; consent_id uuid := gen_random_uuid();
DECLARE answer boolean;
DECLARE prior_referral text := current_setting('app.church_referral', true);
DECLARE prior_crm text := current_setting('app.church_referral_crm', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  PERFORM set_config('app.church_referral_crm', '', true);
  <<operation>>
  BEGIN
    IF p_kind IS NULL OR p_kind NOT IN ('email','phone') OR cardinality(p_fingerprints) NOT BETWEEN 1 AND 2
      OR NOT public.church_referral_liaison(p_tenant, actor) THEN answer := false; EXIT operation; END IF;
    SELECT * INTO r FROM public.church_referrals WHERE id = p_id AND receiving_tenant = p_tenant
      AND state = 'accepted' AND expires_at > clock_timestamp() FOR UPDATE;
    IF NOT FOUND OR NOT EXISTS (SELECT FROM public.church_referral_audit WHERE referral_id = r.id
      AND action = 'crm_requested' AND actor_id = actor AND created_at = now()) THEN answer := false; EXIT operation; END IF;
    PERFORM 1 FROM public.church_referral_secrets WHERE referral_id = r.id AND crm_consent_id IS NULL;
    IF NOT FOUND THEN answer := false; EXIT operation; END IF;
    PERFORM set_config('app.church_referral_crm', p_tenant::text, true);
    SELECT array_agg(DISTINCT i.contact_id) INTO matched FROM public.contact_identifiers i
      JOIN public.contacts c ON c.tenant_id = i.tenant_id AND c.id = i.contact_id
      WHERE i.tenant_id = p_tenant AND i.kind = p_kind AND i.lookup_hash = ANY(p_fingerprints) AND c.erased_at IS NULL;
    IF cardinality(matched) > 1 THEN RAISE unique_violation; END IF;
    contact := matched[1];
    IF contact IS NULL THEN
      contact := p_contact;
      INSERT INTO public.contacts(tenant_id, id, name) VALUES (p_tenant, contact, p_name);
      INSERT INTO public.contact_identifiers(tenant_id, id, contact_id, kind, value_envelope, lookup_hash, search_hash)
        VALUES (p_tenant, p_identifier, contact, p_kind, p_envelope, p_fingerprints[1], p_search);
    ELSE
      PERFORM 1 FROM public.contacts WHERE tenant_id = p_tenant AND id = contact AND erased_at IS NULL FOR SHARE;
      IF NOT FOUND THEN RAISE serialization_failure; END IF;
      PERFORM 1 FROM public.contact_identifiers WHERE tenant_id = p_tenant AND contact_id = contact
        AND kind = p_kind AND lookup_hash = ANY(p_fingerprints) FOR SHARE;
      IF NOT FOUND THEN RAISE serialization_failure; END IF;
    END IF;
    channel := CASE WHEN p_kind = 'email' THEN 'email' ELSE 'sms' END;
    INSERT INTO public.contact_consents(tenant_id, id, contact_id, recorded_by, channel, purpose, notice_version, status, source, evidence, occurred_at)
      VALUES (p_tenant, consent_id, contact, actor, channel, 'church_referral_follow_up', 'church-referral-v1',
        'granted', p_source, 'Permission to contact the person about this church referral', r.sent_at);
    UPDATE public.church_referral_secrets SET crm_consent_id = consent_id WHERE referral_id = r.id;
    INSERT INTO public.church_referral_audit(tenant_id, referral_id, actor_id, action) VALUES (p_tenant, r.id, actor, 'crm_added');
    answer := true; EXIT operation;
  END operation;
  PERFORM set_config('app.church_referral_crm', coalesce(prior_crm, ''), true);
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN answer;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral_crm', coalesce(prior_crm, ''), true);
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.church_referral_subject(p_id uuid, p_hash text, p_withdraw boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
DECLARE r public.church_referrals; s public.church_referral_secrets;
DECLARE answer jsonb;
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  <<operation>>
  BEGIN
    SELECT r0.* INTO r FROM public.church_referrals r0 JOIN public.church_referral_secrets s0 ON s0.referral_id = r0.id
      WHERE r0.id = p_id AND r0.expires_at > clock_timestamp()
        AND ((s0.subject_user_id = actor AND actor IS NOT NULL)
          OR (s0.subject_user_id IS NULL AND s0.withdrawal_hash = p_hash))
      FOR UPDATE OF r0;
    IF NOT FOUND OR r.expires_at <= clock_timestamp() THEN answer := NULL; EXIT operation; END IF;
    SELECT * INTO s FROM public.church_referral_secrets WHERE referral_id = r.id;
    IF NOT FOUND THEN answer := NULL; EXIT operation; END IF;
    IF p_withdraw THEN answer := public.church_referral_withdraw_locked(r, actor); EXIT operation; END IF;
    INSERT INTO public.church_referral_audit(tenant_id, referral_id, actor_id, action) VALUES (r.sending_tenant, r.id, actor, 'subject_read');
    answer := public.church_referral_status(r) || jsonb_build_object('envelope', s.envelope, 'bindingTenant', r.receiving_tenant); EXIT operation;
  END operation;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN answer;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.church_referral_subject_export(p_after uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
DECLARE answer jsonb;
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  <<operation>>
  BEGIN
    WITH visible AS MATERIALIZED (
      SELECT r AS referral, r.sending_tenant, r.receiving_tenant, r.id, r.expires_at
        FROM public.church_referrals r JOIN public.church_referral_secrets s ON s.referral_id = r.id
        WHERE s.subject_user_id = actor AND r.expires_at > clock_timestamp() AND (p_after IS NULL OR r.id > p_after)
        ORDER BY r.id LIMIT 50 FOR SHARE OF r
    ), audit AS (
      INSERT INTO public.church_referral_audit(tenant_id, referral_id, actor_id, action)
        SELECT sending_tenant, id, actor, 'subject_read' FROM visible
    )
    SELECT coalesce(jsonb_agg(public.church_referral_status(v.referral) || jsonb_build_object('envelope', s.envelope, 'bindingTenant', v.receiving_tenant) ORDER BY v.id), '[]')
      INTO result FROM visible v JOIN public.church_referral_secrets s ON s.referral_id = v.id
      WHERE v.expires_at > clock_timestamp();
    answer := result; EXIT operation;
  END operation;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN answer;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_church_referral_review(p_tenant uuid, p_pause boolean, p_after uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); staff text;
DECLARE answer jsonb;
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  <<operation>>
  BEGIN
    staff := public.platform_staff_role(actor);
    IF staff IS NULL THEN answer := NULL; EXIT operation; END IF;
    IF p_pause IS NOT NULL THEN
      IF staff <> 'admin' OR p_tenant IS NULL OR NOT EXISTS (SELECT FROM public.workspaces WHERE tenant_id = p_tenant) THEN answer := NULL; EXIT operation; END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended('referral-send:' || p_tenant, 0));
      INSERT INTO public.church_referral_pause(tenant_id, paused) VALUES (p_tenant, p_pause)
        ON CONFLICT (tenant_id) DO UPDATE SET paused = excluded.paused;
      PERFORM public.platform_staff_log(actor, CASE WHEN p_pause THEN 'church_referral.pause' ELSE 'church_referral.resume' END,
        'ministry', p_tenant::text, p_tenant);
      answer := jsonb_build_object('paused', p_pause); EXIT operation;
    END IF;
    PERFORM public.platform_staff_log(actor, 'church_referral.spam_queue', 'referral', 'queue', NULL);
    answer := (SELECT coalesce(jsonb_agg(to_jsonb(review) ORDER BY review."referralId"), '[]') FROM (
      SELECT r.id AS "referralId", r.sending_tenant AS "sendingTenant", r.receiving_tenant AS "receivingTenant",
        min(a.created_at) AS "reportedAt", coalesce(p.paused, false) AS paused
      FROM public.church_referral_audit a JOIN public.church_referrals r ON r.id = a.referral_id
      LEFT JOIN public.church_referral_pause p ON p.tenant_id = r.sending_tenant
      WHERE a.action = 'spam' AND (p_after IS NULL OR r.id > p_after) AND r.expires_at > clock_timestamp()
      GROUP BY r.id, p.paused ORDER BY r.id LIMIT 51
    ) review); EXIT operation;
  END operation;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN answer;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
-- Removing a membership, or a role or access change that leaves the liaison without referral staff access
-- (workspace_access_change writes grants before the role), removes the appointment and its notices.
CREATE FUNCTION public.church_referral_liaison_lost() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  IF TG_OP = 'UPDATE' AND (NOT EXISTS (SELECT FROM public.church_referral_liaisons WHERE tenant_id = NEW.tenant_id AND user_id = NEW.user_id)
    OR public.church_referral_staff(NEW.tenant_id, NEW.user_id)) THEN
    PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
    RETURN NEW;
  END IF;
  WITH removed AS (
    DELETE FROM public.church_referral_liaisons WHERE tenant_id = OLD.tenant_id AND user_id = OLD.user_id RETURNING user_id
  ) INSERT INTO public.church_referral_audit(tenant_id, liaison_user_id, action)
    SELECT OLD.tenant_id, user_id, 'liaison_removed' FROM removed;
  DELETE FROM public.church_referral_notices WHERE tenant_id = OLD.tenant_id AND recipient_user_id = OLD.user_id;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
CREATE TRIGGER church_referral_membership_deleted BEFORE DELETE ON public.workspace_members
  FOR EACH ROW EXECUTE FUNCTION public.church_referral_liaison_lost();
CREATE TRIGGER church_referral_membership_demoted AFTER UPDATE OF role_id ON public.workspace_members
  FOR EACH ROW EXECUTE FUNCTION public.church_referral_liaison_lost();
--> statement-breakpoint
CREATE FUNCTION public.church_referral_crm_erased() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE r public.church_referrals;
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  FOR r IN SELECT r0.* FROM public.church_referrals r0 JOIN public.church_referral_secrets s ON s.referral_id = r0.id
    WHERE s.crm_consent_id = OLD.id AND r0.receiving_tenant = OLD.tenant_id ORDER BY r0.id FOR UPDATE OF r0 LOOP
    PERFORM public.church_referral_withdraw_locked(r, NULL);
  END LOOP;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
CREATE TRIGGER church_referral_crm_redacted AFTER UPDATE OF redacted_at ON public.contact_consents
  FOR EACH ROW WHEN (OLD.purpose = 'church_referral_follow_up' AND OLD.redacted_at IS NULL AND NEW.redacted_at IS NOT NULL)
  EXECUTE FUNCTION public.church_referral_crm_erased();
CREATE TRIGGER church_referral_crm_deleted AFTER DELETE ON public.contact_consents
  FOR EACH ROW WHEN (OLD.purpose = 'church_referral_follow_up') EXECUTE FUNCTION public.church_referral_crm_erased();
--> statement-breakpoint
CREATE FUNCTION public.church_referral_account_erase(p_actor text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE r public.church_referrals; actor_hash text := encode(sha256(convert_to(p_actor, 'UTF8')), 'hex');
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  IF NOT public.account_erase_active() OR p_actor IS DISTINCT FROM nullif(current_setting('app.user_id', true), '')
    THEN RAISE insufficient_privilege; END IF;
  FOR r IN SELECT r0.* FROM public.church_referrals r0 JOIN public.church_referral_secrets s ON s.referral_id = r0.id
    WHERE s.subject_user_id = p_actor ORDER BY r0.id FOR UPDATE OF r0 LOOP
    PERFORM public.church_referral_withdraw_locked(r, NULL);
  END LOOP;
  DELETE FROM public.church_referral_invites WHERE sender_user_id = p_actor;
  DELETE FROM public.church_referral_notices WHERE recipient_user_id = p_actor;
  UPDATE public.church_referral_liaisons SET assigned_by = NULL WHERE assigned_by = p_actor;
  UPDATE public.church_referrals SET sender_user_id = NULL WHERE sender_user_id = p_actor;
  UPDATE public.church_referral_audit SET actor_id = NULL WHERE actor_id = p_actor;
  UPDATE public.church_referral_audit SET liaison_user_id = NULL WHERE liaison_user_id = p_actor;
  DELETE FROM public.church_referral_limits WHERE scope = 'subject:' || actor_hash OR scope LIKE 'actor:%:' || actor_hash;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
DO $$
DECLARE definition text := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  anchor constant text := 'INSERT INTO public.account_deletions (user_id, reference) VALUES (actor, ref);';
BEGIN
  IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN
    RAISE EXCEPTION 'HC-18: expected one account erase anchor';
  END IF;
  EXECUTE replace(definition, anchor, 'PERFORM public.church_referral_account_erase(actor);' || chr(10) || '  ' || anchor);
END $$;
--> statement-breakpoint
-- This worker lane is deliberately separate from the shared external retention alert hook.
-- It reports aggregate counts; a late sweep is also visible without opening any envelope.
CREATE FUNCTION public.church_referral_retention(p_run boolean, p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE stamp timestamptz := clock_timestamp(); lim integer := least(greatest(coalesce(p_limit, 250), 1), 250);
DECLARE r public.church_referrals; deleted integer := 0; invitations integer := 0; counters integer := 0; audit integer := 0;
DECLARE answer jsonb;
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  <<operation>>
  BEGIN
    IF session_user <> 'harvest_worker' THEN RAISE insufficient_privilege; END IF;
    IF p_run THEN
      FOR r IN SELECT * FROM public.church_referrals WHERE expires_at <= stamp
        ORDER BY expires_at, id LIMIT lim FOR UPDATE SKIP LOCKED LOOP
        DELETE FROM public.church_referral_audit WHERE referral_id = r.id;
        IF r.state = 'sent' THEN
          INSERT INTO public.church_referral_audit(tenant_id, action) VALUES (r.sending_tenant, 'expired');
        END IF;
        DELETE FROM public.church_referrals WHERE id = r.id;
        INSERT INTO public.church_referral_audit(tenant_id, action) VALUES (r.sending_tenant, 'erased');
        deleted := deleted + 1;
      END LOOP;
      DELETE FROM public.church_referral_invites WHERE id IN (SELECT id FROM public.church_referral_invites
        WHERE expires_at <= stamp ORDER BY expires_at, id LIMIT lim FOR UPDATE SKIP LOCKED);
      GET DIAGNOSTICS invitations = ROW_COUNT;
      DELETE FROM public.church_referral_limits WHERE (day, scope) IN (SELECT day, scope FROM public.church_referral_limits
        WHERE day < (stamp AT TIME ZONE 'UTC')::date ORDER BY day, scope LIMIT lim FOR UPDATE SKIP LOCKED);
      GET DIAGNOSTICS counters = ROW_COUNT;
      DELETE FROM public.church_referral_audit WHERE id IN (SELECT id FROM public.church_referral_audit
        WHERE created_at <= stamp - interval '2160 hours' ORDER BY created_at, id LIMIT lim FOR UPDATE SKIP LOCKED);
      GET DIAGNOSTICS audit = ROW_COUNT;
      INSERT INTO public.church_referral_retention_status(singleton, last_run_at) VALUES (true, stamp)
        ON CONFLICT (singleton) DO UPDATE SET last_run_at = greatest(church_referral_retention_status.last_run_at, excluded.last_run_at);
    END IF;
    answer := jsonb_build_object('deleted', deleted, 'invitations', invitations, 'counters', counters, 'audit', audit,
      'backlog', EXISTS (SELECT FROM public.church_referrals WHERE expires_at <= stamp),
      'late', EXISTS (SELECT FROM public.church_referrals WHERE expires_at <= stamp - interval '24 hours'),
    'stale', NOT EXISTS (SELECT FROM public.church_referral_retention_status WHERE last_run_at > stamp - interval '48 hours')); EXIT operation;
  END operation;
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RETURN answer;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.church_referral', coalesce(prior_referral, ''), true);
  RAISE;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION
  public.church_referral_staff(uuid,text), public.church_referral_sender(uuid,text), public.church_referral_liaison(uuid,text),
  public.church_referral_connection(uuid,uuid,uuid), public.church_referral_public_name(uuid),
  public.church_referral_rate(date,text,integer), public.church_referral_status(public.church_referrals),
  public.church_referral_notice(public.church_referrals,text), public.church_referral_withdraw_locked(public.church_referrals,text),
  public.church_referral_liaison_lost(), public.church_referral_destination_lost(), public.church_referral_crm_erased(),
  public.church_referral_account_erase(text), public.church_referral_retention(boolean,integer),
  public.church_referral_liaison_settings(uuid,text[]), public.church_referral_destinations(uuid,uuid),
  public.church_referral_invite(uuid,uuid,uuid,text), public.church_referral_quote(uuid,text),
  public.church_referral_send(uuid,text,text,text,text,text,text,text,jsonb), public.church_referral_list(uuid,text,timestamptz,uuid),
  public.church_referral_notifications(uuid,uuid), public.church_referral_action(uuid,uuid,text,integer,boolean),
  public.church_referral_add_crm(uuid,uuid,uuid,uuid,text,text,text,text[],text,jsonb),
  public.church_referral_subject(uuid,text,boolean), public.church_referral_subject_export(uuid),
  public.platform_church_referral_review(uuid,boolean,uuid)
FROM PUBLIC, harvest_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION
  public.church_referral_liaison_settings(uuid,text[]), public.church_referral_destinations(uuid,uuid),
  public.church_referral_invite(uuid,uuid,uuid,text), public.church_referral_quote(uuid,text),
  public.church_referral_send(uuid,text,text,text,text,text,text,text,jsonb), public.church_referral_list(uuid,text,timestamptz,uuid),
  public.church_referral_notifications(uuid,uuid), public.church_referral_action(uuid,uuid,text,integer,boolean),
  public.church_referral_add_crm(uuid,uuid,uuid,uuid,text,text,text,text[],text,jsonb),
  public.church_referral_subject(uuid,text,boolean), public.church_referral_subject_export(uuid),
  public.platform_church_referral_review(uuid,boolean,uuid)
TO harvest_app;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN
    GRANT EXECUTE ON FUNCTION public.church_referral_retention(boolean,integer) TO harvest_worker;
  END IF;
END $$;
--> statement-breakpoint
-- The CRM purpose and notice version are issued only by the referral definers, never by a generic CRM write.
DO $$
DECLARE definition text := pg_get_functiondef('public.guard_contact_child()'::regprocedure);
  anchor constant text := $anchor$ELSIF NEW.notice_version='connect-immutable' THEN$anchor$;
BEGIN
  IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN
    RAISE EXCEPTION 'HC-18: expected one CRM consent provenance anchor';
  END IF;
  EXECUTE replace(definition, anchor, $branch$
 ELSIF NEW.notice_version = 'church-referral-v1' OR NEW.purpose = 'church_referral_follow_up' THEN
  IF current_user <> pg_get_userbyid((SELECT proowner FROM pg_proc WHERE oid='public.church_referral_action(uuid,uuid,text,integer,boolean)'::regprocedure))
    OR NEW.tenant_id IS DISTINCT FROM nullif(current_setting('app.church_referral_crm', true), '')::uuid
    OR NEW.notice_version <> 'church-referral-v1' OR NEW.purpose <> 'church_referral_follow_up'
    OR NEW.redacted_at IS NOT NULL OR NEW.channel NOT IN ('email','sms')
    OR NEW.status NOT IN ('granted','withdrawn')
    OR (NEW.status = 'granted' AND (NEW.recorded_by IS NULL OR NEW.recorded_by IS DISTINCT FROM nullif(current_setting('app.user_id', true), '')))
    OR (NEW.status = 'withdrawn' AND NEW.recorded_by IS NOT NULL)
  THEN RAISE EXCEPTION 'invalid referral provenance' USING ERRCODE = '42501'; END IF;
  NEW.recorded_at := clock_timestamp();
 ELSIF NEW.notice_version='connect-immutable' THEN$branch$);
END $$;
