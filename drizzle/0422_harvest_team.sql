CREATE TABLE "platform_authenticators" (
	"user_id" text PRIMARY KEY NOT NULL,
	"secret" text NOT NULL,
	"last_step" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_authenticators_shape" CHECK (length("platform_authenticators"."secret") between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "platform_challenges" (
	"session_id" text NOT NULL,
	"purpose" text NOT NULL,
	"challenge" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "platform_challenges_session_id_purpose_pk" PRIMARY KEY("session_id","purpose"),
	CONSTRAINT "platform_challenges_shape" CHECK ("platform_challenges"."purpose" in ('setup','check') and length("platform_challenges"."challenge") between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "platform_check_attempts" (
	"user_id" text PRIMARY KEY NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"locks" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "platform_passkeys" (
	"credential_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"public_key" text NOT NULL,
	"counter" bigint DEFAULT 0 NOT NULL,
	"transports" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_passkeys_shape" CHECK (length("platform_passkeys"."credential_id") between 1 and 1400 and length("platform_passkeys"."public_key") between 1 and 2000)
);
--> statement-breakpoint
CREATE TABLE "platform_recovery_codes" (
	"user_id" text NOT NULL,
	"code_hash" text NOT NULL,
	"used_at" timestamp with time zone,
	CONSTRAINT "platform_recovery_codes_user_id_code_hash_pk" PRIMARY KEY("user_id","code_hash")
);
--> statement-breakpoint
CREATE TABLE "platform_second_checks" (
	"session_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"method" text NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_second_checks_shape" CHECK ("platform_second_checks"."method" in ('passkey','authenticator','recovery','setup'))
);
--> statement-breakpoint
ALTER TABLE "platform_staff" DROP CONSTRAINT "platform_staff_shape";--> statement-breakpoint
ALTER TABLE "platform_authenticators" ADD CONSTRAINT "platform_authenticators_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_challenges" ADD CONSTRAINT "platform_challenges_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_check_attempts" ADD CONSTRAINT "platform_check_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_passkeys" ADD CONSTRAINT "platform_passkeys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_recovery_codes" ADD CONSTRAINT "platform_recovery_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_second_checks" ADD CONSTRAINT "platform_second_checks_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_second_checks" ADD CONSTRAINT "platform_second_checks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "platform_passkeys_user_idx" ON "platform_passkeys" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "platform_second_checks_user_idx" ON "platform_second_checks" USING btree ("user_id");--> statement-breakpoint
-- Today's reviewer is a Helper (decision of 25 December 2026); admin stays. Code from before this migration answers a Helper as not an admin and sets no session, so every
-- staff function refuses it: between the migration and the deploy the staff area is closed, never open.
SELECT set_config('app.platform_staff', 'on', true);--> statement-breakpoint
UPDATE "platform_staff" SET "role" = 'helper' WHERE "role" = 'reviewer';--> statement-breakpoint
SELECT set_config('app.platform_staff', '', true);--> statement-breakpoint
ALTER TABLE "platform_staff" ADD CONSTRAINT "platform_staff_shape" CHECK ("platform_staff"."role" in ('owner','admin','helper') and length("platform_staff"."granted_by") between 1 and 200);
--> statement-breakpoint
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['platform_second_checks','platform_passkeys','platform_authenticators','platform_recovery_codes','platform_challenges','platform_check_attempts'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, harvest_app', t);
    EXECUTE format('CREATE POLICY platform_staff_definer ON public.%I TO PUBLIC USING (current_user <> ''harvest_app'' AND current_setting(''app.platform_staff'', true) = ''on'') WITH CHECK (current_user <> ''harvest_app'' AND current_setting(''app.platform_staff'', true) = ''on'')', t);
  END LOOP;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_staff_grant(p_user text, p_role text, p_by text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE before text;
BEGIN
  IF p_user IS NULL OR p_role IS NULL OR p_role NOT IN ('owner','admin','helper') OR p_by IS NULL OR length(btrim(p_by)) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'invalid staff grant'; END IF;
  IF NOT public.account_lock_present(p_user) THEN RETURN false; END IF;
  before := public.platform_staff_role(p_user);
  PERFORM set_config('app.platform_staff', 'on', true);
  INSERT INTO public.platform_staff(user_id, role, granted_by) VALUES (p_user, p_role, btrim(p_by))
    ON CONFLICT (user_id) DO UPDATE SET role = excluded.role, granted_by = excluded.granted_by, created_at = now(), revoked_at = NULL;
  -- A change of role ends what was passed under the old one.
  IF before IS DISTINCT FROM p_role THEN DELETE FROM public.platform_second_checks WHERE user_id = p_user; END IF;
  INSERT INTO public.platform_staff_audit(actor_id, action, target_type, target_id) VALUES (btrim(p_by), 'staff.grant', 'user', p_user);
  PERFORM set_config('app.platform_staff', '', true);
  RETURN true;
END $$;
--> statement-breakpoint
-- Removing someone ends their sessions and takes their second check away, however the row goes: revoked here, or deleted with their account.
CREATE FUNCTION public.platform_staff_forget() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.platform_staff', true);
BEGIN
  PERFORM set_config('app.platform_staff', 'on', true);
  DELETE FROM public.platform_second_checks WHERE user_id = OLD.user_id;
  DELETE FROM public.platform_passkeys WHERE user_id = OLD.user_id;
  DELETE FROM public.platform_authenticators WHERE user_id = OLD.user_id;
  DELETE FROM public.platform_recovery_codes WHERE user_id = OLD.user_id;
  DELETE FROM public.platform_check_attempts WHERE user_id = OLD.user_id;
  PERFORM set_config('app.platform_staff', coalesce(prior, ''), true);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER platform_staff_removed AFTER UPDATE OF revoked_at ON public.platform_staff FOR EACH ROW
  WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL) EXECUTE FUNCTION public.platform_staff_forget();
--> statement-breakpoint
CREATE TRIGGER platform_staff_deleted AFTER DELETE ON public.platform_staff FOR EACH ROW EXECUTE FUNCTION public.platform_staff_forget();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_staff_revoke(p_user text, p_by text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE n integer;
BEGIN
  IF p_user IS NULL OR p_by IS NULL OR length(btrim(p_by)) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'invalid staff revoke'; END IF;
  PERFORM set_config('app.platform_staff', 'on', true);
  UPDATE public.platform_staff SET revoked_at = now() WHERE user_id = p_user AND revoked_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.platform_staff', 'on', true);
  IF n = 1 THEN
    INSERT INTO public.platform_staff_audit(actor_id, action, target_type, target_id) VALUES (btrim(p_by), 'staff.revoke', 'user', p_user);
    DELETE FROM public.sessions WHERE user_id = p_user;
  END IF;
  PERFORM set_config('app.platform_staff', '', true);
  RETURN n = 1;
END $$;
--> statement-breakpoint
-- The session of this request is the signed-in user's own and still alive. The web layer names both from the verified session.
CREATE FUNCTION public.platform_session_at() RETURNS timestamptz
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.created_at FROM public.sessions s
  WHERE s.id = nullif(current_setting('app.session_id', true), '') AND s.user_id = nullif(current_setting('app.user_id', true), '') AND s.expires_at > now()
$$;
--> statement-breakpoint
CREATE FUNCTION public.platform_checked_within(p_minutes integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.platform_staff', true); ok boolean;
BEGIN
  IF public.platform_session_at() IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.platform_staff', 'on', true);
  SELECT EXISTS (SELECT FROM public.platform_second_checks c WHERE c.session_id = current_setting('app.session_id', true)
    AND c.user_id = current_setting('app.user_id', true) AND c.checked_at > now() - make_interval(mins => p_minutes)) INTO ok;
  PERFORM set_config('app.platform_staff', coalesce(prior, ''), true);
  RETURN ok;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_role_allows(p_role text, p_need text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(p_role = 'owner' OR (p_role = 'admin' AND p_need IN ('answer','publish')) OR (p_role = 'helper' AND p_need = 'answer'), false)
$$;
--> statement-breakpoint
-- 12 hours for lists; 15 minutes (p_fresh) for a report, a picture, a ministry and every change.
CREATE FUNCTION public.platform_staff_passed(p_need text, p_fresh boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT public.platform_role_allows(public.platform_staff_role(nullif(current_setting('app.user_id', true), '')), p_need) THEN RETURN false; END IF;
  RETURN public.platform_checked_within(CASE WHEN p_fresh IS FALSE THEN 720 ELSE 15 END);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_staff_require(p_need text, p_fresh boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT public.platform_role_allows(public.platform_staff_role(nullif(current_setting('app.user_id', true), '')), p_need) THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  IF NOT public.platform_checked_within(CASE WHEN p_fresh IS FALSE THEN 720 ELSE 15 END) THEN RAISE EXCEPTION 'second check required' USING ERRCODE = 'P0001'; END IF;
END $$;
--> statement-breakpoint
-- The caller of a check function: active staff with a live session of their own. Sets the flag that opens the check tables; each function closes it.
CREATE FUNCTION public.platform_check_actor() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
BEGIN
  IF public.platform_staff_role(actor) IS NULL OR public.platform_session_at() IS NULL THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.platform_staff', 'on', true);
  RETURN actor;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_check_state() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.platform_check_actor(); result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'passkeys', coalesce((SELECT jsonb_agg(jsonb_build_object('credentialId', p.credential_id, 'publicKey', p.public_key, 'counter', p.counter, 'transports', p.transports) ORDER BY p.created_at) FROM public.platform_passkeys p WHERE p.user_id = actor), '[]'),
    'authenticator', (SELECT a.secret FROM public.platform_authenticators a WHERE a.user_id = actor),
    'recoveryLeft', (SELECT count(*) FROM public.platform_recovery_codes r WHERE r.user_id = actor AND r.used_at IS NULL),
    'passed', public.platform_checked_within(720), 'fresh', public.platform_checked_within(15),
    'signedInFresh', coalesce(public.platform_session_at() > now() - interval '15 minutes', false),
    'lockedUntil', (SELECT t.locked_until FROM public.platform_check_attempts t WHERE t.user_id = actor AND t.locked_until > now()))
  INTO result;
  PERFORM set_config('app.platform_staff', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
-- One challenge for this session and purpose; taking it removes it, so it is used once even when the check then fails.
CREATE FUNCTION public.platform_challenge_put(p_purpose text, p_challenge text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM public.platform_check_actor();
  INSERT INTO public.platform_challenges(session_id, purpose, challenge, expires_at) VALUES (current_setting('app.session_id', true), p_purpose, p_challenge, now() + interval '5 minutes')
    ON CONFLICT (session_id, purpose) DO UPDATE SET challenge = excluded.challenge, expires_at = excluded.expires_at;
  PERFORM set_config('app.platform_staff', '', true);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_challenge_take(p_purpose text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result text;
BEGIN
  PERFORM public.platform_check_actor();
  DELETE FROM public.platform_challenges c WHERE c.session_id = current_setting('app.session_id', true) AND c.purpose = p_purpose
    RETURNING CASE WHEN c.expires_at > now() THEN c.challenge END INTO result;
  PERFORM set_config('app.platform_staff', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
-- Every try is counted before it is looked at, in a transaction of its own, under the row's lock. The fifth wrong one in a row waits 15 minutes, and each wait after that is twice as long.
CREATE FUNCTION public.platform_check_reserve() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.platform_check_actor(); t public.platform_check_attempts;
BEGIN
  INSERT INTO public.platform_check_attempts(user_id) VALUES (actor) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO t FROM public.platform_check_attempts WHERE user_id = actor FOR UPDATE;
  IF t.locked_until > now() THEN
    PERFORM set_config('app.platform_staff', '', true);
    RETURN false;
  END IF;
  UPDATE public.platform_check_attempts SET
    failures = CASE WHEN t.failures >= 4 THEN 0 ELSE t.failures + 1 END,
    locks = CASE WHEN t.failures >= 4 THEN t.locks + 1 ELSE t.locks END,
    locked_until = CASE WHEN t.failures >= 4 THEN now() + interval '15 minutes' * power(2, least(t.locks, 6)) END
    WHERE user_id = actor;
  PERFORM set_config('app.platform_staff', '', true);
  RETURN true;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_check_failed(p_method text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.platform_check_actor();
BEGIN
  PERFORM public.platform_staff_log(actor, 'staff.check.failed', 'method', p_method, NULL);
  PERFORM set_config('app.platform_staff', '', true);
END $$;
--> statement-breakpoint
-- Marks this session as checked. Internal: only the two functions below call it, after the proof was used up.
CREATE FUNCTION public.platform_check_mark(p_actor text, p_method text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM set_config('app.platform_staff', 'on', true);
  INSERT INTO public.platform_second_checks(session_id, user_id, method, checked_at) VALUES (current_setting('app.session_id', true), p_actor, p_method, now())
    ON CONFLICT (session_id) DO UPDATE SET user_id = excluded.user_id, method = excluded.method, checked_at = excluded.checked_at;
  DELETE FROM public.platform_check_attempts WHERE user_id = p_actor;
END $$;
--> statement-breakpoint
-- The web layer verified the passkey or the code; this uses it up, so the same one cannot pass twice. A recovery code also needs a sign-in from the last 15 minutes.
CREATE FUNCTION public.platform_check_pass(p_method text, p_credential text, p_counter bigint, p_step bigint, p_recovery_hash text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.platform_check_actor(); n integer := 0;
BEGIN
  IF p_method = 'passkey' THEN
    UPDATE public.platform_passkeys SET counter = p_counter WHERE credential_id = p_credential AND user_id = actor AND (p_counter > counter OR (p_counter = 0 AND counter = 0));
    GET DIAGNOSTICS n = ROW_COUNT;
  ELSIF p_method = 'authenticator' THEN
    UPDATE public.platform_authenticators SET last_step = p_step WHERE user_id = actor AND p_step > last_step;
    GET DIAGNOSTICS n = ROW_COUNT;
  ELSIF p_method = 'recovery' AND public.platform_session_at() > now() - interval '15 minutes' THEN
    UPDATE public.platform_recovery_codes SET used_at = now() WHERE user_id = actor AND code_hash = p_recovery_hash AND used_at IS NULL;
    GET DIAGNOSTICS n = ROW_COUNT;
  END IF;
  IF n = 1 THEN
    PERFORM public.platform_check_mark(actor, p_method);
    PERFORM public.platform_staff_log(actor, CASE p_method WHEN 'recovery' THEN 'staff.check.recovery' ELSE 'staff.check.passed' END, 'method', p_method, NULL);
  END IF;
  PERFORM set_config('app.platform_staff', '', true);
  RETURN n = 1;
END $$;
--> statement-breakpoint
-- Changing what proves it is you needs a sign-in from the last 15 minutes, and, once there is a second check, one passed in the last 15 minutes too.
CREATE FUNCTION public.platform_check_may_change(p_actor text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE enrolled boolean;
BEGIN
  PERFORM set_config('app.platform_staff', 'on', true);
  SELECT EXISTS (SELECT FROM public.platform_passkeys WHERE user_id = p_actor) OR EXISTS (SELECT FROM public.platform_authenticators WHERE user_id = p_actor) INTO enrolled;
  IF NOT coalesce(public.platform_session_at() > now() - interval '15 minutes', false) OR (enrolled AND NOT public.platform_checked_within(15)) THEN
    RAISE EXCEPTION 'second check required' USING ERRCODE = 'P0001';
  END IF;
  PERFORM set_config('app.platform_staff', 'on', true);
END $$;
--> statement-breakpoint
-- Adds a passkey or the authenticator. The first one brings the ten recovery codes, and passes the check for this session.
CREATE FUNCTION public.platform_check_enrol(p_method text, p_credential text, p_public_key text, p_counter bigint, p_transports jsonb, p_secret text, p_step bigint, p_recovery_hashes text[]) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.platform_check_actor(); first boolean;
BEGIN
  PERFORM public.platform_check_may_change(actor);
  SELECT NOT EXISTS (SELECT FROM public.platform_recovery_codes WHERE user_id = actor) INTO first;
  IF first AND coalesce(cardinality(p_recovery_hashes), 0) <> 10 THEN RAISE EXCEPTION 'ten recovery codes are required'; END IF;
  IF p_method = 'passkey' THEN
    INSERT INTO public.platform_passkeys(credential_id, user_id, public_key, counter, transports) VALUES (p_credential, actor, p_public_key, p_counter, coalesce(p_transports, '[]'));
  ELSIF p_method = 'authenticator' THEN
    INSERT INTO public.platform_authenticators(user_id, secret, last_step) VALUES (actor, p_secret, p_step)
      ON CONFLICT (user_id) DO UPDATE SET secret = excluded.secret, last_step = excluded.last_step, created_at = now();
  ELSE RAISE EXCEPTION 'invalid method'; END IF;
  IF first THEN INSERT INTO public.platform_recovery_codes(user_id, code_hash) SELECT actor, unnest(p_recovery_hashes); END IF;
  PERFORM public.platform_check_mark(actor, 'setup');
  PERFORM public.platform_staff_log(actor, 'staff.check.added', 'method', p_method, NULL);
  PERFORM set_config('app.platform_staff', '', true);
  RETURN first;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_check_remove(p_method text, p_credential text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.platform_check_actor(); n integer := 0; methods integer;
BEGIN
  PERFORM public.platform_check_may_change(actor);
  -- One lock per person, so two removals at once cannot take the last two.
  PERFORM pg_advisory_xact_lock(hashtextextended('platform-check:' || actor, 0));
  SELECT (SELECT count(*) FROM public.platform_passkeys WHERE user_id = actor) + (SELECT count(*) FROM public.platform_authenticators WHERE user_id = actor) INTO methods;
  IF methods <= 1 THEN PERFORM set_config('app.platform_staff', '', true); RETURN false; END IF;
  IF p_method = 'passkey' THEN DELETE FROM public.platform_passkeys WHERE user_id = actor AND credential_id = p_credential;
  ELSIF p_method = 'authenticator' THEN DELETE FROM public.platform_authenticators WHERE user_id = actor;
  END IF;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 1 THEN PERFORM public.platform_staff_log(actor, 'staff.check.removed', 'method', p_method, NULL); END IF;
  PERFORM set_config('app.platform_staff', '', true);
  RETURN n = 1;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_check_codes(p_recovery_hashes text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.platform_check_actor();
BEGIN
  PERFORM public.platform_check_may_change(actor);
  IF coalesce(cardinality(p_recovery_hashes), 0) <> 10 THEN RAISE EXCEPTION 'ten recovery codes are required'; END IF;
  DELETE FROM public.platform_recovery_codes WHERE user_id = actor;
  INSERT INTO public.platform_recovery_codes(user_id, code_hash) SELECT actor, unnest(p_recovery_hashes);
  PERFORM public.platform_staff_log(actor, 'staff.check.codes', 'method', 'recovery', NULL);
  PERFORM set_config('app.platform_staff', '', true);
END $$;
--> statement-breakpoint
-- Every staff function from before now asks the one check. Their bodies are otherwise unchanged.
CREATE OR REPLACE FUNCTION public.platform_church_directory_queue(p_state text, p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF p_state IS NULL OR p_state NOT IN ('pending', 'verified', 'reported', 'suspended') THEN RAISE EXCEPTION 'invalid state' USING ERRCODE = '22023'; END IF;
  PERFORM set_config('app.church_directory_staff', 'on', true);
  PERFORM set_config('app.church_directory_read', 'on', true);
  WITH listings AS MATERIALIZED (
    SELECT e.*, n.value #>> '{}' AS name,
      coalesce(e.verified_facts <> public.church_listing_facts(e.tenant_id)
        AND (e.verified_at IS NOT NULL OR (e.rejected_reason IS NULL AND e.suspended_at IS NULL)), false) AS changed
    FROM public.church_directory_entries e
    JOIN public.ministry_profiles p ON p.tenant_id = e.tenant_id AND p.published
    JOIN public.ministry_profile_fields n ON n.tenant_id = e.tenant_id AND n.field = 'name' AND n.visibility = 'public'
    WHERE e.opted_in
  ), chosen AS (
    SELECT * FROM listings l WHERE CASE p_state
      WHEN 'pending' THEN (l.changed AND l.verified_at IS NOT NULL) OR (l.verified_at IS NULL AND l.rejected_reason IS NULL AND l.suspended_at IS NULL)
      WHEN 'verified' THEN l.verified_at IS NOT NULL
      WHEN 'suspended' THEN l.suspended_at IS NOT NULL
      ELSE EXISTS (SELECT FROM public.church_listing_reports r WHERE r.tenant_id = l.tenant_id AND r.resolved_at IS NULL) END
    ORDER BY l.tenant_id LIMIT greatest(1, least(coalesce(p_limit, 50), 100))
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('ministryId', q.tenant_id, 'name', q.name, 'verifiedAt', q.verified_at,
    'expired', coalesce(q.verified_at <= now() - interval '12 months 30 days', false), 'changed', q.changed, 'suspended', q.suspended_at IS NOT NULL, 'reason', q.rejected_reason,
    'method', q.claim_method, 'evidence', q.claim_evidence, 'publicVenues', q.public_venues_confirmed_at IS NOT NULL,
    'approved', CASE WHEN q.changed THEN q.verified_facts END, 'current', CASE WHEN q.changed THEN public.church_listing_facts(q.tenant_id) END,
    'locations', coalesce((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'address1', l.address1, 'address2', l.address2, 'city', l.city, 'region', l.region, 'postalCode', l.postal_code, 'country', l.country)
      ORDER BY l.is_primary DESC, l.name, l.id) FROM public.ministry_locations l WHERE l.tenant_id = q.tenant_id AND l.visibility = 'public'), '[]'),
    -- Never who reported.
    'reports', coalesce((SELECT jsonb_agg(jsonb_build_object('kind', r.kind, 'detail', r.detail, 'createdAt', r.created_at) ORDER BY r.created_at)
      FROM public.church_listing_reports r WHERE r.tenant_id = q.tenant_id AND r.resolved_at IS NULL), '[]'),
    'duplicates', coalesce((SELECT jsonb_agg(jsonb_build_object('ministryId', o.tenant_id, 'name', o.name) ORDER BY o.tenant_id)
      FROM listings o WHERE o.tenant_id <> q.tenant_id AND lower(o.name) = lower(q.name) AND EXISTS (
        SELECT FROM public.ministry_locations a JOIN public.ministry_locations b ON lower(a.city) = lower(b.city) AND a.country = b.country
        WHERE a.tenant_id = q.tenant_id AND b.tenant_id = o.tenant_id AND a.visibility = 'public' AND b.visibility = 'public')), '[]'))
    ORDER BY q.tenant_id), '[]')
  INTO result FROM chosen q;
  PERFORM set_config('app.church_directory_staff', '', true);
  PERFORM set_config('app.church_directory_read', '', true);
  PERFORM public.platform_staff_log(actor, 'church_directory.queue', 'queue', p_state, NULL);
  RETURN result;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_church_directory_verify(p_tenant uuid, p_verified boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); changed integer;
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF p_tenant IS NULL OR p_verified IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.church_directory_staff', 'on', true);
  PERFORM set_config('app.church_directory_read', 'on', true);
  UPDATE public.church_directory_entries SET verified_facts = CASE WHEN p_verified THEN public.church_listing_facts(p_tenant) ELSE verified_facts END, verified_at = CASE WHEN p_verified THEN CASE WHEN verified_at > now() - interval '12 months' THEN verified_at ELSE now() END END,
      rejected_reason = CASE WHEN p_verified THEN NULL ELSE rejected_reason END, suspended_at = CASE WHEN p_verified THEN NULL ELSE suspended_at END
    WHERE tenant_id = p_tenant;
  GET DIAGNOSTICS changed = ROW_COUNT;
  PERFORM set_config('app.church_directory_staff', '', true);
  PERFORM set_config('app.church_directory_read', '', true);
  IF changed = 0 THEN RETURN false; END IF;
  PERFORM public.platform_staff_log(actor, CASE WHEN p_verified THEN 'church_directory.verify' ELSE 'church_directory.unverify' END,
    'ministry', p_tenant::text, p_tenant);
  RETURN true;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_church_listing_decide(p_tenant uuid, p_action text, p_reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); found_one boolean;
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF p_tenant IS NULL OR p_action IS NULL OR p_action NOT IN ('reject', 'suspend', 'dismiss') THEN RETURN false; END IF;
  IF p_action <> 'dismiss' AND coalesce(btrim(p_reason), '') = '' THEN RETURN false; END IF;
  PERFORM set_config('app.church_directory_staff', 'on', true);
  SELECT true INTO found_one FROM public.church_directory_entries WHERE tenant_id = p_tenant;
  IF found_one THEN
    IF p_action <> 'dismiss' THEN
      UPDATE public.church_directory_entries SET verified_at = NULL, rejected_reason = btrim(p_reason),
        suspended_at = CASE WHEN p_action = 'suspend' THEN now() ELSE suspended_at END WHERE tenant_id = p_tenant;
    END IF;
    UPDATE public.church_listing_reports SET resolved_at = now() WHERE tenant_id = p_tenant AND resolved_at IS NULL;
  END IF;
  PERFORM set_config('app.church_directory_staff', '', true);
  IF found_one IS NOT TRUE THEN RETURN false; END IF;
  PERFORM public.platform_staff_log(actor, 'church_directory.' || p_action, 'ministry', p_tenant::text, p_tenant);
  RETURN true;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_church_referral_review(p_tenant uuid, p_pause boolean, p_after uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); staff text;
DECLARE answer jsonb;
DECLARE prior_referral text := current_setting('app.church_referral', true);
BEGIN
  PERFORM set_config('app.church_referral', 'on', true);
  <<operation>>
  BEGIN
    staff := public.platform_staff_role(actor);
    IF staff IS NULL OR NOT public.platform_staff_passed(CASE WHEN p_pause IS NULL THEN 'answer' ELSE 'publish' END, true) THEN answer := NULL; EXIT operation; END IF;
    IF p_pause IS NOT NULL THEN
      IF p_tenant IS NULL OR NOT EXISTS (SELECT FROM public.workspaces WHERE tenant_id = p_tenant) THEN answer := NULL; EXIT operation; END IF;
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
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_community_appeal_decline(p_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); tenant uuid;
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.community_takedown', 'on', true);
  UPDATE public.community_takedown_appeals SET status = 'declined', decided_by = actor, decided_at = now() WHERE id = p_id AND status = 'open' RETURNING tenant_id INTO tenant;
  PERFORM set_config('app.community_takedown', '', true);
  IF tenant IS NULL THEN RETURN false; END IF;
  PERFORM public.platform_staff_log(actor, 'community.appeal.declined', 'community_takedown_appeal', p_id::text, tenant);
  RETURN true;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_community_open_count()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); n integer;
BEGIN
  PERFORM public.platform_staff_require('answer', false);
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.community_takedown', 'on', true);
  SELECT count(*)::integer INTO n FROM public.community_harvest_reports WHERE status = 'open';
  PERFORM set_config('app.community_takedown', '', true);
  RETURN n;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_community_reports(p_status text, p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); raw jsonb; r jsonb; result jsonb := '[]'::jsonb;
  ministry text; community record; excerpt text; found_target boolean;
BEGIN
  PERFORM public.platform_staff_require('answer', true);
  PERFORM public.community_definer_reset();
  IF p_status IS NULL OR p_status NOT IN ('open','reviewed','dismissed') THEN RAISE EXCEPTION 'invalid report status' USING ERRCODE = '22023'; END IF;
  PERFORM set_config('app.community_takedown', 'on', true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'tenantId', x.tenant_id, 'communityId', x.community_id, 'targetType', x.target_type, 'targetId', x.target_id,
      'reason', x.reason, 'note', x.note, 'status', x.status, 'createdAt', x.created_at,
      'hidden', EXISTS (SELECT FROM public.community_takedowns t WHERE t.target_type = x.target_type AND t.target_id = x.target_id AND t.hidden),
      -- The ministry's latest review request, shown next to the community's report and pause.
      'appeal', CASE WHEN x.target_type = 'community' THEN (SELECT jsonb_build_object('id', a.id, 'message', a.message, 'status', a.status, 'createdAt', a.created_at)
        FROM public.community_takedown_appeals a WHERE a.community_id = x.community_id ORDER BY a.created_at DESC LIMIT 1) END) ORDER BY x.created_at DESC, x.id DESC), '[]'::jsonb)
    INTO raw FROM (SELECT * FROM public.community_harvest_reports h WHERE h.status = p_status ORDER BY h.created_at DESC, h.id DESC LIMIT least(greatest(coalesce(p_limit, 25), 1), 100)) x;
  PERFORM set_config('app.community_takedown', '', true);
  -- Names and a short excerpt of what was reported, read one ministry at a time through the existing tenant-keyed definer policies.
  FOR r IN SELECT * FROM jsonb_array_elements(raw) LOOP
    PERFORM set_config('app.community_definer_tenant', r->>'tenantId', true);
    SELECT w.name INTO ministry FROM public.workspaces w WHERE w.tenant_id = (r->>'tenantId')::uuid;
    SELECT c.name, c.slug INTO community FROM public.communities c WHERE c.tenant_id = (r->>'tenantId')::uuid AND c.id = (r->>'communityId')::uuid;
    excerpt := NULL; found_target := true;
    IF r->>'targetType' = 'post' THEN
      SELECT left(p.title || ' · ' || p.body_text, 280) INTO excerpt FROM public.community_posts p WHERE p.tenant_id = (r->>'tenantId')::uuid AND p.id = (r->>'targetId')::uuid AND p.removed_at IS NULL;
      found_target := FOUND;
    ELSIF r->>'targetType' = 'comment' THEN
      SELECT left(c.body, 280) INTO excerpt FROM public.community_comments c WHERE c.tenant_id = (r->>'tenantId')::uuid AND c.id = (r->>'targetId')::uuid AND c.removed_at IS NULL;
      found_target := FOUND;
    END IF;
    result := result || jsonb_build_array(r || jsonb_build_object('ministry', ministry, 'community', community.name, 'slug', community.slug, 'excerpt', excerpt, 'removed', NOT found_target));
  END LOOP;
  PERFORM public.community_definer_reset();
  PERFORM public.platform_staff_log(actor, 'community.reports', 'queue', p_status, NULL);
  RETURN result;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_community_resolve_report(p_id uuid, p_status text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); tenant uuid;
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  PERFORM public.community_definer_reset();
  IF p_status IS NULL OR p_status NOT IN ('reviewed','dismissed') THEN RAISE EXCEPTION 'invalid report status' USING ERRCODE = '22023'; END IF;
  PERFORM set_config('app.community_takedown', 'on', true);
  UPDATE public.community_harvest_reports SET status = p_status, resolved_by = actor, resolved_at = now() WHERE id = p_id AND status = 'open' RETURNING tenant_id INTO tenant;
  PERFORM set_config('app.community_takedown', '', true);
  IF tenant IS NULL THEN RETURN false; END IF;
  PERFORM public.platform_staff_log(actor, 'community.report.' || p_status, 'community_harvest_report', p_id::text, tenant);
  RETURN true;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_community_takedown(p_type text, p_target uuid, p_hidden boolean, p_reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); scope record;
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  PERFORM public.community_definer_reset();
  IF p_type IS NULL OR p_type NOT IN ('community','post','comment') OR p_target IS NULL OR p_hidden IS NULL
    OR (p_hidden AND nullif(btrim(coalesce(p_reason, '')), '') IS NULL) THEN RAISE EXCEPTION 'a reason is required to hide' USING ERRCODE = '22023'; END IF;
  PERFORM set_config('app.community_takedown', 'on', true);
  SELECT h.tenant_id, h.community_id INTO scope FROM public.community_harvest_reports h WHERE h.target_type = p_type AND h.target_id = p_target ORDER BY h.created_at LIMIT 1;
  IF NOT FOUND THEN PERFORM set_config('app.community_takedown', '', true); RETURN false; END IF;
  INSERT INTO public.community_takedowns (target_type, target_id, tenant_id, community_id, hidden, reason, changed_by, changed_at)
    VALUES (p_type, p_target, scope.tenant_id, scope.community_id, p_hidden, CASE WHEN p_hidden THEN left(btrim(p_reason), 500) END, actor, now())
    ON CONFLICT (target_type, target_id) DO UPDATE SET hidden = EXCLUDED.hidden, reason = EXCLUDED.reason, changed_by = EXCLUDED.changed_by, changed_at = EXCLUDED.changed_at;
  -- Restoring a community answers its open review request.
  IF p_type = 'community' AND NOT p_hidden THEN
    UPDATE public.community_takedown_appeals SET status = 'restored', decided_by = actor, decided_at = now() WHERE community_id = p_target AND status = 'open';
  END IF;
  PERFORM set_config('app.community_takedown', '', true);
  PERFORM public.platform_staff_log(actor, CASE WHEN p_hidden THEN 'community.takedown.hide' ELSE 'community.takedown.restore' END, p_type, p_target::text, scope.tenant_id);
  RETURN true;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_discover_decide(p_type text, p_id uuid, p_decision text, p_reason text, p_version integer)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); tenant uuid; n integer; outcome text;
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  IF p_decision IS NULL OR p_decision NOT IN ('approve','reject','suspend','reinstate') THEN RAISE EXCEPTION 'invalid review decision'; END IF;
  PERFORM set_config('app.discover_platform', 'on', true);
  SELECT count(*), min(tenant_id::text)::uuid INTO n, tenant FROM public.discover_controls WHERE resource_type = p_type AND resource_id = p_id;
  PERFORM set_config('app.discover_platform', '', true);
  IF n <> 1 THEN RETURN 'not_found'; END IF;
  outcome := public.discover_platform_decide(tenant, p_type, p_id, p_decision, p_reason, actor, p_version);
  PERFORM public.platform_staff_log(actor, 'discover.decision.' || p_decision, p_type, p_id::text, tenant);
  RETURN outcome;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_discover_queue(p_state text, p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  PERFORM public.platform_staff_require('answer', false);
  result := public.discover_platform_queue(p_state, p_limit);
  PERFORM public.platform_staff_log(actor, 'discover.queue', 'queue', p_state, NULL);
  RETURN result;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_discover_reports(p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  PERFORM public.platform_staff_require('answer', true);
  result := public.discover_platform_reports(p_limit);
  PERFORM public.platform_staff_log(actor, 'discover.reports', 'queue', 'open', NULL);
  RETURN result;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_discover_resolve_report(p_id uuid, p_status text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); done boolean;
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  done := public.discover_platform_resolve_report(p_id, p_status, actor);
  IF done THEN PERFORM public.platform_staff_log(actor, 'discover.report.' || p_status, 'report', p_id::text, NULL); END IF;
  RETURN done;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_discover_standing(p_tenant uuid, p_suspended boolean, p_reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  PERFORM public.discover_platform_standing(p_tenant, p_suspended, p_reason, actor);
  PERFORM public.platform_staff_log(actor, CASE WHEN p_suspended THEN 'discover.standing.suspend' ELSE 'discover.standing.restore' END, 'ministry', p_tenant::text, p_tenant);
  RETURN true;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_first_week_totals()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); latest timestamp; result jsonb;
BEGIN
  PERFORM public.platform_staff_require('answer', false);
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.first_week_totals', 'on', true);
  -- The newest month (UTC) that ended at least 30 days ago, and the five before it. Only months not stored yet are counted.
  latest := date_trunc('month', (now() AT TIME ZONE 'UTC') - interval '30 days') - interval '1 month';
  WITH months AS (
    SELECT g.month FROM generate_series(latest - interval '5 months', latest, interval '1 month') g(month)
    WHERE NOT EXISTS (SELECT 1 FROM public.platform_first_week_months s WHERE s.month = g.month::date)),
  made AS (
    SELECT date_trunc('month', w.created_at AT TIME ZONE 'UTC') AS month, f.hidden_at IS NOT NULL AS hid, coalesce(f.steps_done, '[]'::jsonb) AS done,
      f.next_steps IS NOT NULL AS first_done, f.next_steps IS NOT NULL AND coalesce(f.steps_done, '[]'::jsonb) @> (f.next_steps -> 'steps') AS next_done
    FROM public.ministry_first_steps f JOIN public.workspaces w ON w.tenant_id = f.tenant_id),
  ministries AS (
    SELECT m.month, count(x.month) AS n, count(*) FILTER (WHERE x.first_done) AS f, count(*) FILTER (WHERE x.next_done) AS x, count(*) FILTER (WHERE x.hid) AS h
    FROM months m LEFT JOIN made x ON x.month = m.month GROUP BY m.month),
  -- Steps that can only be done inside another one are left out (src/lib/first-steps.ts, containedSteps).
  steps AS (
    SELECT t.month, (SELECT jsonb_object_agg(k.step, public.first_week_cell(c.c, t.n - c.c >= 10))
      FROM unnest(ARRAY['people', 'form', 'team', 'event', 'ways', 'gift', 'receipt', 'community', 'page', 'course', 'partners', 'times', 'project']) k(step)
      CROSS JOIN LATERAL (SELECT count(*) AS c FROM made x WHERE x.month = t.month AND x.done ? k.step) c) AS cells
    FROM ministries t),
  people AS (
    SELECT m.month, count(u.id) AS n, count(u.id) FILTER (WHERE p.onboarding_completed_at IS NOT NULL) AS c,
      count(u.id) FILTER (WHERE p.onboarding_completed_at IS NULL AND p.onboarding_skipped_at IS NOT NULL) AS k
    FROM months m LEFT JOIN public.users u ON date_trunc('month', u.created_at AT TIME ZONE 'UTC') = m.month AND u.email NOT LIKE 'deleted-%@deleted.invalid'
    LEFT JOIN public.user_profiles p ON p.user_id = u.id GROUP BY m.month),
  stopped AS (
    SELECT m.month, (SELECT jsonb_object_agg(k.step, public.first_week_cell(c.c, true)) FROM unnest(ARRAY['type', 'goal', 'name', 'plan']) k(step)
      CROSS JOIN LATERAL (SELECT count(*) AS c FROM public.onboarding_resume r WHERE r.step = k.step AND date_trunc('month', r.updated_at AT TIME ZONE 'UTC') = m.month) c) AS cells
    FROM months m)
  INSERT INTO public.platform_first_week_months (month, totals)
  SELECT a.month::date, jsonb_build_object(
    'ministries', jsonb_build_object('created', public.first_week_cell(a.n, true), 'firstDone', public.first_week_cell(a.f, a.n - a.f >= 10),
      'nextDone', public.first_week_cell(a.x, a.n - a.x >= 10 AND NOT (a.f >= 10 AND a.n - a.f >= 10 AND a.f - a.x < 10)),
      'hid', public.first_week_cell(a.h, a.n - a.h >= 10), 'steps', s.cells),
    'people', jsonb_build_object('accounts', public.first_week_cell(b.n, true),
      'finished', public.first_week_cell(b.c, least(b.c, b.k, b.n - b.c - b.k) >= 10),
      'skipped', public.first_week_cell(b.k, least(b.c, b.k, b.n - b.c - b.k) >= 10)),
    'unfinished', q.cells)
  FROM ministries a JOIN people b ON b.month = a.month JOIN steps s ON s.month = a.month JOIN stopped q ON q.month = a.month
  ON CONFLICT (month) DO NOTHING;
  SELECT jsonb_build_object('months', jsonb_agg(s.totals || jsonb_build_object('month', to_char(s.month, 'YYYY-MM')) ORDER BY s.month DESC)) INTO result
  FROM (SELECT month, totals FROM public.platform_first_week_months ORDER BY month DESC LIMIT 6) s;
  PERFORM set_config('app.first_week_totals', '', true);
  PERFORM public.platform_staff_log(actor, 'totals.first_week', 'report', 'first_week', NULL);
  RETURN result;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_giving_open_count()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); n integer;
BEGIN
  PERFORM public.platform_staff_require('answer', false);
  PERFORM set_config('app.giving_definer', 'on', true);
  SELECT count(*)::integer INTO n FROM public.giving_reports WHERE status = 'open';
  PERFORM set_config('app.giving_definer', '', true);
  RETURN n;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_giving_reports(p_status text, p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  PERFORM public.platform_staff_require('answer', true);
  IF p_status IS NULL OR p_status NOT IN ('open','reviewed','dismissed') THEN RAISE EXCEPTION 'invalid report status' USING ERRCODE = '22023'; END IF;
  PERFORM set_config('app.giving_definer', 'on', true);
  SELECT coalesce(jsonb_agg(x ORDER BY x->>'createdAt' DESC, x->>'id' DESC), '[]'::jsonb) INTO result FROM (
    SELECT jsonb_build_object('id', r.id, 'tenantId', r.tenant_id, 'ministry', w.name, 'page', r.page, 'ref', r.ref, 'reason', r.reason, 'note', r.note, 'status', r.status,
      'createdAt', r.created_at, 'hidden', coalesce(s.hidden, false)) x
    FROM public.giving_reports r JOIN public.workspaces w ON w.tenant_id = r.tenant_id LEFT JOIN public.giving_standing s ON s.tenant_id = r.tenant_id
    WHERE r.status = p_status ORDER BY r.created_at DESC, r.id DESC LIMIT least(greatest(coalesce(p_limit, 25), 1), 100)) q;
  PERFORM set_config('app.giving_definer', '', true);
  PERFORM public.platform_staff_log(actor, 'giving.reports', 'queue', p_status, NULL);
  RETURN result;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_giving_resolve_report(p_id uuid, p_status text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); tenant uuid;
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  IF p_status IS NULL OR p_status NOT IN ('reviewed','dismissed') THEN RAISE EXCEPTION 'invalid report status' USING ERRCODE = '22023'; END IF;
  PERFORM set_config('app.giving_definer', 'on', true);
  UPDATE public.giving_reports SET status = p_status, resolved_by = actor, resolved_at = now() WHERE id = p_id AND status = 'open' RETURNING tenant_id INTO tenant;
  PERFORM set_config('app.giving_definer', '', true);
  IF tenant IS NULL THEN RETURN false; END IF;
  PERFORM public.platform_staff_log(actor, 'giving.report.' || p_status, 'giving_report', p_id::text, tenant);
  RETURN true;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_giving_standing(p_tenant uuid, p_hidden boolean, p_reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  -- Staff admins only (founder, 26 Nov: the same rule as a Discover standing change). Reviewers read and resolve reports.
  IF p_hidden IS NULL OR (p_hidden AND nullif(btrim(coalesce(p_reason, '')), '') IS NULL) THEN RAISE EXCEPTION 'a reason is required to hide' USING ERRCODE = '22023'; END IF;
  PERFORM set_config('app.giving_definer', 'on', true);
  PERFORM set_config('app.giving_definer_tenant', coalesce(p_tenant::text, ''), true);
  IF NOT EXISTS (SELECT FROM public.workspaces w WHERE w.tenant_id = p_tenant) THEN
    PERFORM set_config('app.giving_definer', '', true); PERFORM set_config('app.giving_definer_tenant', '', true); RETURN false;
  END IF;
  INSERT INTO public.giving_standing (tenant_id, hidden, reason, changed_by, changed_at) VALUES (p_tenant, p_hidden, CASE WHEN p_hidden THEN left(btrim(p_reason), 500) END, actor, now())
    ON CONFLICT (tenant_id) DO UPDATE SET hidden = EXCLUDED.hidden, reason = EXCLUDED.reason, changed_by = EXCLUDED.changed_by, changed_at = EXCLUDED.changed_at;
  PERFORM set_config('app.giving_definer', '', true); PERFORM set_config('app.giving_definer_tenant', '', true);
  PERFORM public.platform_staff_log(actor, CASE WHEN p_hidden THEN 'giving.standing.hide' ELSE 'giving.standing.restore' END, 'ministry', p_tenant::text, p_tenant);
  RETURN true;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_inquiry_reports(p_after_at timestamp with time zone, p_after uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.inquiries', 'on', true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'ministryId', i.sender_tenant_id, 'name', i.sender_name, 'reason', i.report_reason,
    'message', i.message, 'reportedAt', i.reported_at) ORDER BY i.reported_at, i.id), '[]')
  INTO result FROM (SELECT * FROM public.inquiries WHERE reported_at IS NOT NULL AND report_resolved_at IS NULL
    AND (p_after IS NULL OR (reported_at, id) > (p_after_at, p_after)) ORDER BY reported_at, id LIMIT 101) i;
  PERFORM public.inquiry_close();
  PERFORM public.platform_staff_log(actor, 'minister_directory.reports', 'queue', 'inquiries', NULL);
  RETURN result;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_inquiry_resolve(p_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); changed integer;
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.inquiries', 'on', true);
  UPDATE public.inquiries SET report_resolved_at = now() WHERE id = p_id AND reported_at IS NOT NULL AND report_resolved_at IS NULL;
  GET DIAGNOSTICS changed = ROW_COUNT;
  PERFORM public.inquiry_close();
  IF changed = 0 THEN RETURN false; END IF;
  PERFORM public.platform_staff_log(actor, 'minister_directory.reports', 'inquiry', p_id::text, NULL);
  RETURN true;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_minister_decide(p_id uuid, p_suspended boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); changed integer;
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF p_id IS NULL OR p_suspended IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.minister_directory_staff', 'on', true);
  UPDATE public.minister_profiles SET suspended_at = CASE WHEN p_suspended THEN coalesce(suspended_at, now()) END WHERE id = p_id;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed > 0 THEN UPDATE public.minister_reports SET resolved_at = now() WHERE minister_id = p_id AND resolved_at IS NULL; END IF;
  PERFORM set_config('app.minister_directory_staff', '', true);
  IF changed = 0 THEN RETURN false; END IF;
  PERFORM public.platform_staff_log(actor, CASE WHEN p_suspended THEN 'minister_directory.suspend' ELSE 'minister_directory.restore' END, 'minister', p_id::text, NULL);
  RETURN true;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_minister_reports()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.minister_directory_staff', 'on', true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'ministerId', r.minister_id, 'reason', r.reason, 'note', r.note, 'createdAt', r.created_at,
    'displayName', m.display_name, 'about', m.about, 'experience', m.experience, 'skills', to_jsonb(m.skills), 'denominationOther', m.denomination_other, 'suspended', m.suspended_at IS NOT NULL)
    ORDER BY r.created_at, r.id), '[]')
  INTO result FROM (SELECT * FROM public.minister_reports WHERE resolved_at IS NULL ORDER BY created_at, id LIMIT 100) r
    JOIN public.minister_profiles m ON m.id = r.minister_id;
  PERFORM set_config('app.minister_directory_staff', '', true);
  PERFORM public.platform_staff_log(actor, 'minister_directory.reports', 'queue', 'open', NULL);
  RETURN result;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_reading_plan_decide(p_id uuid, p_decision text, p_reason text, p_version integer)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); plan public.reading_plans; outcome text;
BEGIN
  PERFORM public.platform_staff_require('publish', true);
  IF p_decision IS NULL OR p_decision NOT IN ('approve', 'reject', 'suspend', 'reinstate') THEN RAISE EXCEPTION 'invalid review decision'; END IF;
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT * INTO plan FROM public.reading_plans r WHERE r.id = p_id FOR UPDATE;
  IF NOT FOUND THEN outcome := 'not_found';
  ELSIF p_decision IN ('approve', 'reject') AND plan.version IS DISTINCT FROM p_version THEN outcome := 'stale';
  ELSIF p_decision = 'approve' AND plan.status = 'submitted' THEN
    outcome := 'approved';
    UPDATE public.reading_plans SET status = outcome, published = draft, review_reason = NULL, version = version + 1, updated_at = clock_timestamp() WHERE id = p_id;
  ELSIF p_decision = 'reject' AND plan.status = 'submitted' THEN
    outcome := 'rejected';
    UPDATE public.reading_plans SET status = outcome, review_reason = p_reason, version = version + 1, updated_at = clock_timestamp() WHERE id = p_id;
  ELSIF p_decision = 'suspend' AND plan.published IS NOT NULL THEN
    outcome := 'suspended';
    UPDATE public.reading_plans SET status = outcome, published = NULL, review_reason = p_reason, version = version + 1, updated_at = clock_timestamp() WHERE id = p_id;
  ELSIF p_decision = 'reinstate' AND plan.status = 'suspended' THEN
    outcome := 'draft';
    UPDATE public.reading_plans SET status = outcome, review_reason = NULL, version = version + 1, updated_at = clock_timestamp() WHERE id = p_id;
  ELSE outcome := 'not_reviewable';
  END IF;
  PERFORM set_config('app.reading_plans', '', true);
  IF outcome IN ('approved', 'rejected', 'suspended', 'draft') THEN
    PERFORM public.platform_staff_log(actor, 'reading_plan.' || p_decision, 'reading_plan', p_id::text, plan.tenant_id);
  END IF;
  RETURN outcome;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_reading_plan_published(p_page integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  PERFORM public.platform_staff_require('answer', false);
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT coalesce(jsonb_agg(q.item ORDER BY q.title, q.id), '[]'::jsonb) INTO result FROM (
    SELECT r.id, r.published->>'title' AS title, jsonb_build_object('id', r.id, 'title', r.published->>'title', 'ministry', w.name) AS item
    FROM public.reading_plans r JOIN public.workspaces w ON w.tenant_id = r.tenant_id
    WHERE r.published IS NOT NULL ORDER BY r.published->>'title', r.id OFFSET (greatest(coalesce(p_page, 1), 1) - 1) * 50 LIMIT 51) q;
  PERFORM set_config('app.reading_plans', '', true);
  PERFORM public.platform_staff_log(actor, 'reading_plan.published', 'queue', 'published', NULL);
  RETURN result;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_reading_plan_queue(p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  PERFORM public.platform_staff_require('answer', false);
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT coalesce(jsonb_agg(q.item ORDER BY q.updated_at, q.id), '[]'::jsonb) INTO result FROM (
    SELECT r.updated_at, r.id, jsonb_build_object('id', r.id, 'ministry', w.name, 'draft', r.draft, 'version', r.version, 'submittedAt', r.updated_at) AS item
    FROM public.reading_plans r JOIN public.workspaces w ON w.tenant_id = r.tenant_id
    WHERE r.status = 'submitted' ORDER BY r.updated_at, r.id LIMIT least(greatest(coalesce(p_limit, 25), 1), 100)) q;
  PERFORM set_config('app.reading_plans', '', true);
  PERFORM public.platform_staff_log(actor, 'reading_plan.queue', 'queue', 'submitted', NULL);
  RETURN result;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.reading_plan_cover(p_id uuid, p_draft boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); plan public.reading_plans; result jsonb; chosen text;
  prior text := current_setting('app.tenant_id', true); staff boolean := false;
BEGIN
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT * INTO plan FROM public.reading_plans r WHERE r.id = p_id;
  PERFORM set_config('app.reading_plans', '', true);
  IF plan.id IS NULL THEN RETURN NULL; END IF;
  IF NOT p_draft THEN chosen := plan.published->>'cover';
  ELSIF actor IS NOT NULL THEN
    -- catalog_staff answers for the ministry of the transaction; a picture request has none, so name the plan's for the question only.
    PERFORM set_config('app.tenant_id', plan.tenant_id::text, true);
    staff := public.catalog_staff(plan.tenant_id) IS TRUE OR public.platform_staff_passed('answer', true);
    PERFORM set_config('app.tenant_id', coalesce(prior, ''), true);
    IF staff THEN chosen := plan.draft->>'cover'; END IF;
  END IF;
  IF chosen IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.reading_plans', 'on', true);
  SELECT jsonb_build_object('key', f.key, 'name', f.name, 'mime', f.mime) INTO result FROM public.reading_plan_cover_files f
    WHERE f.tenant_id = plan.tenant_id AND f.id::text = chosen AND f.status = 'ready';
  PERFORM set_config('app.reading_plans', '', true);
  RETURN result;
END $function$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_staff_forget(), public.platform_session_at(), public.platform_checked_within(integer), public.platform_role_allows(text,text), public.platform_staff_passed(text,boolean),
  public.platform_staff_require(text,boolean), public.platform_check_actor(), public.platform_check_state(), public.platform_challenge_put(text,text), public.platform_challenge_take(text), public.platform_check_reserve(),
  public.platform_check_failed(text), public.platform_check_mark(text,text), public.platform_check_pass(text,text,bigint,bigint,text), public.platform_check_may_change(text),
  public.platform_check_enrol(text,text,text,bigint,jsonb,text,bigint,text[]), public.platform_check_remove(text,text), public.platform_check_codes(text[]) FROM PUBLIC, harvest_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_staff_passed(text,boolean), public.platform_check_state(), public.platform_challenge_put(text,text), public.platform_challenge_take(text), public.platform_check_reserve(),
  public.platform_check_failed(text), public.platform_check_pass(text,text,bigint,bigint,text), public.platform_check_enrol(text,text,text,bigint,jsonb,text,bigint,text[]), public.platform_check_remove(text,text),
  public.platform_check_codes(text[]) TO harvest_app;
