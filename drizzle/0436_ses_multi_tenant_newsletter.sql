-- Track 1 (ses-core): additive schema for multi-tenant SES newsletter sending,
-- native SES tenant isolation metadata, sender setup rate limiting, and
-- SECURITY DEFINER RPCs. All live sending flags remain hard-off in code.

ALTER TABLE "public"."newsletter_connections"
  ADD COLUMN IF NOT EXISTS "provider" text NOT NULL DEFAULT 'synthetic',
  ADD COLUMN IF NOT EXISTS "ses_identity_arn" text,
  ADD COLUMN IF NOT EXISTS "mail_from_domain" text,
  ADD COLUMN IF NOT EXISTS "dkim_tokens" jsonb,
  ADD COLUMN IF NOT EXISTS "revoked_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "revocation_reason" text,
  ADD COLUMN IF NOT EXISTS "last_error_code" text,
  ADD COLUMN IF NOT EXISTS "sending_status" text NOT NULL DEFAULT 'active';
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'newsletter_connections_provider_check') THEN
    ALTER TABLE "public"."newsletter_connections"
      ADD CONSTRAINT "newsletter_connections_provider_check"
      CHECK ("provider" IN ('synthetic', 'ses'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'newsletter_connections_sending_status_check') THEN
    ALTER TABLE "public"."newsletter_connections"
      ADD CONSTRAINT "newsletter_connections_sending_status_check"
      CHECK ("sending_status" IN ('active', 'paused', 'suspended'));
  END IF;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "public"."newsletter_ses_tenants" (
  "tenant_id" uuid PRIMARY KEY NOT NULL,
  "ses_tenant_name" text NOT NULL,
  "ses_tenant_id" text,
  "configuration_set_name" text NOT NULL,
  "enforcement_level" text NOT NULL DEFAULT 'standard',
  "tenant_suppression_enabled" boolean NOT NULL DEFAULT true,
  "sending_status" text NOT NULL DEFAULT 'active',
  "suspended_reason" text,
  "suspended_at" timestamp with time zone,
  "synced_at" timestamp with time zone,
  "version" integer NOT NULL DEFAULT 1,
  CONSTRAINT "newsletter_ses_tenants_tenant_id_workspaces_tenant_id_fk"
    FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE CASCADE,
  CONSTRAINT "newsletter_ses_tenants_ses_tenant_name_unique" UNIQUE ("ses_tenant_name"),
  CONSTRAINT "newsletter_ses_tenants_configuration_set_name_unique" UNIQUE ("configuration_set_name"),
  CONSTRAINT "newsletter_ses_tenants_enforcement_level_check"
    CHECK ("enforcement_level" IN ('standard', 'strict', 'none')),
  CONSTRAINT "newsletter_ses_tenants_sending_status_check"
    CHECK ("sending_status" IN ('active', 'paused', 'suspended'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "public"."newsletter_sender_rate_limits" (
  "tenant_id" uuid NOT NULL,
  "action" text NOT NULL,
  "window_start" timestamp with time zone NOT NULL,
  "count" integer NOT NULL DEFAULT 0,
  CONSTRAINT "newsletter_sender_rate_limits_tenant_id_action_window_start_pk"
    PRIMARY KEY ("tenant_id", "action", "window_start"),
  CONSTRAINT "newsletter_sender_rate_limits_tenant_id_workspaces_tenant_id_fk"
    FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE CASCADE,
  CONSTRAINT "newsletter_sender_rate_limits_count_check" CHECK ("count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "public"."newsletter_ses_tenants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."newsletter_ses_tenants" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON "public"."newsletter_ses_tenants" FROM PUBLIC, harvest_app;
ALTER TABLE "public"."newsletter_sender_rate_limits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."newsletter_sender_rate_limits" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON "public"."newsletter_sender_rate_limits" FROM PUBLIC, harvest_app;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'harvest_worker') THEN
    REVOKE ALL ON "public"."newsletter_ses_tenants" FROM harvest_worker;
    REVOKE ALL ON "public"."newsletter_sender_rate_limits" FROM harvest_worker;
  END IF;

  EXECUTE format($p$CREATE POLICY newsletter_ses_tenants_admin ON public.newsletter_ses_tenants FOR SELECT TO harvest_app
    USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
      AND EXISTS (
        SELECT 1 FROM public.workspace_members m
        WHERE m.tenant_id = newsletter_ses_tenants.tenant_id
          AND m.user_id = nullif(current_setting('app.user_id', true), '')
          AND public.newsletter_capability(public.access_role(m.tenant_id, m.user_id, 'newsletter', m.role_id), 'newsletter:delivery')
      ))$p$);

  EXECUTE format($p$CREATE POLICY newsletter_ses_tenants_owner ON public.newsletter_ses_tenants TO %I
    USING ((session_user = 'harvest_worker' AND current_setting('app.nl_send_worker', true) = 'on')
      OR tenant_id = nullif(current_setting('app.nl_send_tenant', true), '')::uuid)
    WITH CHECK ((session_user = 'harvest_worker' AND current_setting('app.nl_send_worker', true) = 'on')
      OR tenant_id = nullif(current_setting('app.nl_send_tenant', true), '')::uuid)$p$, current_user);

  EXECUTE format($p$CREATE POLICY newsletter_sender_rate_limits_owner ON public.newsletter_sender_rate_limits TO %I
    USING ((session_user = 'harvest_worker' AND current_setting('app.nl_send_worker', true) = 'on')
      OR tenant_id = nullif(current_setting('app.nl_send_tenant', true), '')::uuid)
    WITH CHECK ((session_user = 'harvest_worker' AND current_setting('app.nl_send_worker', true) = 'on')
      OR tenant_id = nullif(current_setting('app.nl_send_tenant', true), '')::uuid)$p$, current_user);
END $$;
GRANT SELECT ON "public"."newsletter_ses_tenants" TO harvest_app;
GRANT INSERT (provider, mail_from_domain, dkim_tokens) ON "public"."newsletter_connections" TO harvest_app;
--> statement-breakpoint
-- Real-domain counterpart to 0073's synthetic newsletter_domain_check:
-- no .example.test restriction, refuses revoked domains, preserves advisory lock
-- and global verified-domain uniqueness across tenants.
CREATE OR REPLACE FUNCTION public.newsletter_domain_apply_ses_state(
  p_tenant uuid,
  p_id uuid,
  p_check_revision text,
  p_ownership boolean,
  p_spf boolean,
  p_dkim boolean,
  p_bounce boolean,
  p_dmarc boolean,
  p_ses_identity_arn text DEFAULT NULL,
  p_mail_from_domain text DEFAULT NULL,
  p_dkim_tokens jsonb DEFAULT NULL,
  p_last_error_code text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  current_domain text;
  is_revoked timestamptz;
  owns boolean;
  has_spf boolean := coalesce(p_spf, false);
  has_dkim boolean := coalesce(p_dkim, false);
  has_bounce boolean := coalesce(p_bounce, false);
  has_dmarc boolean := coalesce(p_dmarc, false);
  prev_worker text := current_setting('app.nl_send_worker', true);
  prev_tenant text := current_setting('app.nl_send_tenant', true);
  updated boolean := false;
BEGIN
  IF session_user <> 'harvest_worker' THEN
    RAISE insufficient_privilege;
  END IF;
  PERFORM set_config('app.nl_send_worker', 'on', true);
  PERFORM set_config('app.nl_send_tenant', p_tenant::text, true);

  SELECT c.domain, c.revoked_at
    INTO current_domain, is_revoked
    FROM public.newsletter_connections c
   WHERE c.tenant_id = p_tenant
     AND c.id = p_id
     AND c.xmin::text = p_check_revision;

  IF NOT FOUND OR is_revoked IS NOT NULL THEN
    PERFORM set_config('app.nl_send_worker', coalesce(prev_worker, ''), true);
    PERFORM set_config('app.nl_send_tenant', coalesce(prev_tenant, ''), true);
    RETURN false;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(current_domain, 0));

  owns := coalesce(p_ownership, false) AND NOT EXISTS (
    SELECT 1 FROM public.newsletter_connections other
     WHERE other.domain = current_domain
       AND other.tenant_id <> p_tenant
       AND other.ownership AND other.spf AND other.dkim AND other.bounce AND other.dmarc
  );

  UPDATE public.newsletter_connections c
     SET checked_at = clock_timestamp(),
         provider = 'ses',
         ownership = owns,
         spf = has_spf,
         dkim = has_dkim,
         bounce = has_bounce,
         dmarc = has_dmarc,
         ses_identity_arn = coalesce(p_ses_identity_arn, c.ses_identity_arn),
         mail_from_domain = coalesce(p_mail_from_domain, c.mail_from_domain),
         dkim_tokens = coalesce(p_dkim_tokens, c.dkim_tokens),
         last_error_code = p_last_error_code,
         version = c.version + (
           (c.ownership, c.spf, c.dkim, c.bounce, c.dmarc) IS DISTINCT FROM
           (owns, has_spf, has_dkim, has_bounce, has_dmarc)
         )::integer
   WHERE c.tenant_id = p_tenant
     AND c.id = p_id
     AND c.xmin::text = p_check_revision
     AND c.revoked_at IS NULL;

  updated := FOUND;
  PERFORM set_config('app.nl_send_worker', coalesce(prev_worker, ''), true);
  PERFORM set_config('app.nl_send_tenant', coalesce(prev_tenant, ''), true);
  RETURN updated;
END $$;
--> statement-breakpoint
-- Capability-checked counterpart to newsletter_domain_apply_ses_state for harvest_app web requests:
-- verifies newsletter:delivery, refuses revoked domains, acquires advisory lock, and enforces uniqueness.
CREATE OR REPLACE FUNCTION public.newsletter_domain_verify_ses_state(
  p_tenant uuid,
  p_id uuid,
  p_check_revision text,
  p_ownership boolean,
  p_spf boolean,
  p_dkim boolean,
  p_bounce boolean,
  p_dmarc boolean,
  p_ses_identity_arn text DEFAULT NULL,
  p_mail_from_domain text DEFAULT NULL,
  p_dkim_tokens jsonb DEFAULT NULL,
  p_last_error_code text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  current_domain text;
  is_revoked timestamptz;
  owns boolean;
  has_spf boolean := coalesce(p_spf, false);
  has_dkim boolean := coalesce(p_dkim, false);
  has_bounce boolean := coalesce(p_bounce, false);
  has_dmarc boolean := coalesce(p_dmarc, false);
  prev_worker text := current_setting('app.nl_send_worker', true);
  prev_tenant text := current_setting('app.nl_send_tenant', true);
  caller_tenant uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
  caller_user text := nullif(current_setting('app.user_id', true), '');
  updated boolean := false;
BEGIN
  IF p_tenant IS NULL OR caller_tenant IS DISTINCT FROM p_tenant OR caller_user IS NULL THEN
    RAISE insufficient_privilege;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members m
     WHERE m.tenant_id = p_tenant
       AND m.user_id = caller_user
       AND public.newsletter_capability(public.access_role(m.tenant_id, m.user_id, 'newsletter', m.role_id), 'newsletter:delivery')
  ) THEN
    RAISE insufficient_privilege;
  END IF;

  PERFORM set_config('app.nl_send_worker', '', true);
  PERFORM set_config('app.nl_send_tenant', p_tenant::text, true);

  SELECT c.domain, c.revoked_at
    INTO current_domain, is_revoked
    FROM public.newsletter_connections c
   WHERE c.tenant_id = p_tenant
     AND c.id = p_id
     AND c.xmin::text = p_check_revision;

  IF NOT FOUND OR is_revoked IS NOT NULL THEN
    PERFORM set_config('app.nl_send_worker', coalesce(prev_worker, ''), true);
    PERFORM set_config('app.nl_send_tenant', coalesce(prev_tenant, ''), true);
    RETURN false;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(current_domain, 0));

  owns := coalesce(p_ownership, false) AND NOT EXISTS (
    SELECT 1 FROM public.newsletter_connections other
     WHERE other.domain = current_domain
       AND other.tenant_id <> p_tenant
       AND other.ownership AND other.spf AND other.dkim AND other.bounce AND other.dmarc
  );

  UPDATE public.newsletter_connections c
     SET checked_at = clock_timestamp(),
         provider = 'ses',
         ownership = owns,
         spf = has_spf,
         dkim = has_dkim,
         bounce = has_bounce,
         dmarc = has_dmarc,
         ses_identity_arn = coalesce(p_ses_identity_arn, c.ses_identity_arn),
         mail_from_domain = coalesce(p_mail_from_domain, c.mail_from_domain),
         dkim_tokens = coalesce(p_dkim_tokens, c.dkim_tokens),
         last_error_code = p_last_error_code,
         version = c.version + (
           (c.ownership, c.spf, c.dkim, c.bounce, c.dmarc) IS DISTINCT FROM
           (owns, has_spf, has_dkim, has_bounce, has_dmarc)
         )::integer
   WHERE c.tenant_id = p_tenant
     AND c.id = p_id
     AND c.xmin::text = p_check_revision
     AND c.revoked_at IS NULL;

  updated := FOUND;
  PERFORM set_config('app.nl_send_worker', coalesce(prev_worker, ''), true);
  PERFORM set_config('app.nl_send_tenant', coalesce(prev_tenant, ''), true);
  RETURN updated;
END $$;
--> statement-breakpoint
-- Capability-checked domain revocation: sets revoked_at, clears all 5 verification flags, bumps version.
CREATE OR REPLACE FUNCTION public.newsletter_revoke_domain(
  p_tenant uuid,
  p_domain uuid,
  p_reason text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  prev_worker text := current_setting('app.nl_send_worker', true);
  prev_tenant text := current_setting('app.nl_send_tenant', true);
  caller_tenant uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
  caller_user text := nullif(current_setting('app.user_id', true), '');
  updated boolean := false;
BEGIN
  IF p_tenant IS NULL OR caller_tenant IS DISTINCT FROM p_tenant OR caller_user IS NULL THEN
    RAISE insufficient_privilege;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members m
     WHERE m.tenant_id = p_tenant
       AND m.user_id = caller_user
       AND public.newsletter_capability(public.access_role(m.tenant_id, m.user_id, 'newsletter', m.role_id), 'newsletter:delivery')
  ) THEN
    RAISE insufficient_privilege;
  END IF;

  PERFORM set_config('app.nl_send_worker', '', true);
  PERFORM set_config('app.nl_send_tenant', p_tenant::text, true);

  UPDATE public.newsletter_connections c
     SET revoked_at = clock_timestamp(),
         revocation_reason = left(nullif(btrim(p_reason), ''), 500),
         ownership = false,
         spf = false,
         dkim = false,
         bounce = false,
         dmarc = false,
         sending_status = 'suspended',
         checked_at = clock_timestamp(),
         version = c.version + 1
   WHERE c.tenant_id = p_tenant
     AND c.id = p_domain
     AND c.revoked_at IS NULL;

  updated := FOUND;
  PERFORM set_config('app.nl_send_worker', coalesce(prev_worker, ''), true);
  PERFORM set_config('app.nl_send_tenant', coalesce(prev_tenant, ''), true);
  RETURN updated;
END $$;
--> statement-breakpoint
-- Worker/admin-only per-tenant sending status update (pause / suspend / resume).
-- Non-worker callers cannot set 'suspended' or clear a worker-imposed 'suspended' status.
CREATE OR REPLACE FUNCTION public.newsletter_tenant_set_sending_status(
  p_tenant uuid,
  p_status text,
  p_reason text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  prev_worker text := current_setting('app.nl_send_worker', true);
  prev_tenant text := current_setting('app.nl_send_tenant', true);
  caller_tenant uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
  caller_user text := nullif(current_setting('app.user_id', true), '');
  is_worker boolean := (session_user = 'harvest_worker');
  is_admin boolean := false;
  current_status text;
  updated boolean := false;
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('active', 'paused', 'suspended') THEN
    RAISE EXCEPTION 'INVALID_SENDING_STATUS' USING ERRCODE = '22023';
  END IF;
  IF p_tenant IS NULL THEN
    RAISE insufficient_privilege;
  END IF;

  IF NOT is_worker THEN
    IF caller_tenant IS NOT DISTINCT FROM p_tenant AND caller_user IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM public.workspace_members m
         WHERE m.tenant_id = p_tenant
           AND m.user_id = caller_user
           AND public.newsletter_capability(public.access_role(m.tenant_id, m.user_id, 'newsletter', m.role_id), 'newsletter:delivery')
      ) INTO is_admin;
    END IF;
    IF NOT is_admin OR p_status = 'suspended' THEN
      RAISE insufficient_privilege;
    END IF;
  END IF;

  PERFORM set_config('app.nl_send_worker', CASE WHEN is_worker THEN 'on' ELSE '' END, true);
  PERFORM set_config('app.nl_send_tenant', p_tenant::text, true);

  IF NOT is_worker THEN
    SELECT t.sending_status
      INTO current_status
      FROM public.newsletter_ses_tenants t
     WHERE t.tenant_id = p_tenant
     FOR UPDATE;
    IF FOUND AND current_status = 'suspended' THEN
      PERFORM set_config('app.nl_send_worker', coalesce(prev_worker, ''), true);
      PERFORM set_config('app.nl_send_tenant', coalesce(prev_tenant, ''), true);
      RAISE insufficient_privilege;
    END IF;
  END IF;

  UPDATE public.newsletter_ses_tenants t
     SET sending_status = p_status,
         suspended_reason = CASE WHEN p_status = 'active' THEN NULL ELSE left(nullif(btrim(p_reason), ''), 500) END,
         suspended_at = CASE WHEN p_status = 'active' THEN NULL ELSE clock_timestamp() END,
         synced_at = clock_timestamp(),
         version = t.version + 1
   WHERE t.tenant_id = p_tenant;

  updated := FOUND;
  PERFORM set_config('app.nl_send_worker', coalesce(prev_worker, ''), true);
  PERFORM set_config('app.nl_send_tenant', coalesce(prev_tenant, ''), true);
  RETURN updated;
END $$;
--> statement-breakpoint
-- Atomic fixed-window sender rate limiter returning true if allowed, false if exhausted.
CREATE OR REPLACE FUNCTION public.newsletter_sender_rate_check(
  p_tenant uuid,
  p_action text,
  p_limit integer,
  p_window_seconds integer
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  prev_worker text := current_setting('app.nl_send_worker', true);
  prev_tenant text := current_setting('app.nl_send_tenant', true);
  caller_tenant uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
  caller_user text := nullif(current_setting('app.user_id', true), '');
  is_worker boolean := (session_user = 'harvest_worker');
  v_window timestamp with time zone;
  v_count integer;
  v_allowed boolean := false;
BEGIN
  IF p_tenant IS NULL OR p_action IS NULL OR length(p_action) NOT BETWEEN 1 AND 64
     OR p_limit IS NULL OR p_limit <= 0
     OR p_window_seconds IS NULL OR p_window_seconds <= 0 THEN
    RAISE EXCEPTION 'INVALID_RATE_LIMIT_ARGS' USING ERRCODE = '22023';
  END IF;

  IF NOT is_worker THEN
    IF caller_tenant IS DISTINCT FROM p_tenant OR caller_user IS NULL THEN
      RAISE insufficient_privilege;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.workspace_members m
       WHERE m.tenant_id = p_tenant
         AND m.user_id = caller_user
         AND public.newsletter_capability(public.access_role(m.tenant_id, m.user_id, 'newsletter', m.role_id), 'newsletter:delivery')
    ) THEN
      RAISE insufficient_privilege;
    END IF;
  END IF;

  v_window := to_timestamp(floor(extract(epoch FROM clock_timestamp()) / p_window_seconds) * p_window_seconds);

  PERFORM set_config('app.nl_send_worker', CASE WHEN is_worker THEN 'on' ELSE '' END, true);
  PERFORM set_config('app.nl_send_tenant', p_tenant::text, true);

  INSERT INTO public.newsletter_sender_rate_limits (tenant_id, action, window_start, count)
  VALUES (p_tenant, p_action, v_window, 1)
  ON CONFLICT (tenant_id, action, window_start)
  DO UPDATE SET count = public.newsletter_sender_rate_limits.count + 1
    WHERE public.newsletter_sender_rate_limits.count < p_limit
  RETURNING count INTO v_count;

  v_allowed := FOUND;
  PERFORM set_config('app.nl_send_worker', coalesce(prev_worker, ''), true);
  PERFORM set_config('app.nl_send_tenant', coalesce(prev_tenant, ''), true);
  RETURN v_allowed;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.newsletter_domain_apply_ses_state(uuid, uuid, text, boolean, boolean, boolean, boolean, boolean, text, text, jsonb, text) FROM PUBLIC, harvest_app;
REVOKE ALL ON FUNCTION public.newsletter_domain_verify_ses_state(uuid, uuid, text, boolean, boolean, boolean, boolean, boolean, text, text, jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.newsletter_revoke_domain(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.newsletter_tenant_set_sending_status(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.newsletter_sender_rate_check(uuid, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.newsletter_domain_verify_ses_state(uuid, uuid, text, boolean, boolean, boolean, boolean, boolean, text, text, jsonb, text) TO harvest_app;
GRANT EXECUTE ON FUNCTION public.newsletter_revoke_domain(uuid, uuid, text) TO harvest_app;
GRANT EXECUTE ON FUNCTION public.newsletter_tenant_set_sending_status(uuid, text, text) TO harvest_app;
GRANT EXECUTE ON FUNCTION public.newsletter_sender_rate_check(uuid, text, integer, integer) TO harvest_app;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'harvest_worker') THEN
    GRANT EXECUTE ON FUNCTION public.newsletter_domain_apply_ses_state(uuid, uuid, text, boolean, boolean, boolean, boolean, boolean, text, text, jsonb, text) TO harvest_worker;
    GRANT EXECUTE ON FUNCTION public.newsletter_tenant_set_sending_status(uuid, text, text) TO harvest_worker;
    GRANT EXECUTE ON FUNCTION public.newsletter_sender_rate_check(uuid, text, integer, integer) TO harvest_worker;
  END IF;
END $$;
