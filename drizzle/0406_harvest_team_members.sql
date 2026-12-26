CREATE TABLE "platform_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"token_hash" text NOT NULL,
	"invited_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "platform_invitations_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "platform_invitations_shape" CHECK ("platform_invitations"."role" in ('owner','admin','helper') and length("platform_invitations"."email") between 3 and 320 and "platform_invitations"."email" = lower("platform_invitations"."email"))
);
--> statement-breakpoint
ALTER TABLE "platform_staff" ADD COLUMN "setup_token_hash" text;--> statement-breakpoint
ALTER TABLE "platform_staff" ADD COLUMN "setup_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "platform_invitations" ADD CONSTRAINT "platform_invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "platform_invitations_email_idx" ON "platform_invitations" USING btree ("email");--> statement-breakpoint
ALTER TABLE "platform_invitations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_invitations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "platform_invitations" FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE POLICY platform_staff_definer ON "platform_invitations" TO PUBLIC USING (current_user <> 'harvest_app' AND current_setting('app.platform_staff', true) = 'on') WITH CHECK (current_user <> 'harvest_app' AND current_setting('app.platform_staff', true) = 'on');
--> statement-breakpoint
-- There is always an owner. Whoever changes who is an owner takes this lock first, and always before any staff row's lock: the statement triggers below take it
-- before a row is touched, so account deletion and the team functions cannot wait for each other. Account lock, where one is needed, comes before it.
CREATE FUNCTION public.platform_owners_lock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('platform-owners', 0));
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER platform_staff_owners_lock BEFORE UPDATE OR DELETE ON public.platform_staff FOR EACH STATEMENT EXECUTE FUNCTION public.platform_owners_lock();
--> statement-breakpoint
CREATE FUNCTION public.platform_keep_an_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.platform_staff', true); others boolean;
BEGIN
  IF OLD.role = 'owner' AND OLD.revoked_at IS NULL AND (TG_OP = 'DELETE' OR NEW.role <> 'owner' OR NEW.revoked_at IS NOT NULL) THEN
    PERFORM set_config('app.platform_staff', 'on', true);
    SELECT EXISTS (SELECT FROM public.platform_staff s WHERE s.role = 'owner' AND s.revoked_at IS NULL AND s.user_id <> OLD.user_id) INTO others;
    PERFORM set_config('app.platform_staff', coalesce(prior, ''), true);
    IF NOT others THEN RAISE EXCEPTION 'last owner' USING ERRCODE = 'P0001'; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER platform_staff_keep_an_owner BEFORE UPDATE OR DELETE ON public.platform_staff FOR EACH ROW EXECUTE FUNCTION public.platform_keep_an_owner();
--> statement-breakpoint
-- Takes someone's second check and open sessions away; setting up again needs a new sign-in and the link whose hash is stored. Internal.
CREATE FUNCTION public.platform_reset_member(p_user text, p_hash text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM set_config('app.platform_staff', 'on', true);
  UPDATE public.platform_staff SET setup_token_hash = p_hash, setup_expires_at = now() + interval '7 days' WHERE user_id = p_user;
  DELETE FROM public.platform_second_checks WHERE user_id = p_user;
  DELETE FROM public.platform_passkeys WHERE user_id = p_user;
  DELETE FROM public.platform_authenticators WHERE user_id = p_user;
  DELETE FROM public.platform_recovery_codes WHERE user_id = p_user;
  DELETE FROM public.platform_check_attempts WHERE user_id = p_user;
  DELETE FROM public.sessions WHERE user_id = p_user;
END $$;
--> statement-breakpoint
-- Ops only, from scripts/platform-staff.ts: the one way an owner's second check is reset.
CREATE FUNCTION public.platform_staff_reset(p_user text, p_hash text, p_by text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF p_hash IS NULL OR p_by IS NULL OR length(btrim(p_by)) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'invalid staff reset'; END IF;
  IF public.platform_staff_role(p_user) IS NULL THEN RETURN false; END IF;
  PERFORM public.platform_reset_member(p_user, p_hash);
  INSERT INTO public.platform_staff_audit(actor_id, action, target_type, target_id) VALUES (btrim(p_by), 'staff.check.reset', 'user', p_user);
  PERFORM set_config('app.platform_staff', '', true);
  RETURN true;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_team_list() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.platform_staff_require('team', false);
  PERFORM set_config('app.platform_staff', 'on', true);
  SELECT jsonb_build_object(
    'members', coalesce((SELECT jsonb_agg(jsonb_build_object('userId', s.user_id, 'name', u.name, 'email', u.email, 'role', s.role, 'since', s.created_at,
        'protected', EXISTS (SELECT FROM public.platform_passkeys p WHERE p.user_id = s.user_id) OR EXISTS (SELECT FROM public.platform_authenticators a WHERE a.user_id = s.user_id))
        ORDER BY s.created_at, s.user_id) FROM public.platform_staff s JOIN public.users u ON u.id = s.user_id WHERE s.revoked_at IS NULL), '[]'),
    'invitations', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'role', i.role, 'expiresAt', i.expires_at) ORDER BY i.created_at, i.id)
        FROM public.platform_invitations i WHERE i.expires_at > now()), '[]'))
  INTO result;
  PERFORM set_config('app.platform_staff', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
-- No email is sent: the owner copies the link. A new invitation for an address replaces the open one.
CREATE FUNCTION public.platform_team_invite(p_email text, p_role text, p_hash text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); address text := lower(btrim(p_email)); made uuid;
BEGIN
  PERFORM public.platform_staff_require('team', true);
  PERFORM set_config('app.platform_staff', 'on', true);
  -- An invitation is kept only while it can still be used: the address is someone's, and History keeps who invited.
  DELETE FROM public.platform_invitations WHERE email = address OR expires_at <= now();
  INSERT INTO public.platform_invitations(email, role, token_hash, invited_by, expires_at) VALUES (address, p_role, p_hash, actor, now() + interval '7 days') RETURNING id INTO made;
  PERFORM public.platform_staff_log(actor, 'staff.invite', 'invitation', made::text, NULL);
  PERFORM set_config('app.platform_staff', '', true);
  RETURN made;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_team_invitation_revoke(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); n integer;
BEGIN
  PERFORM public.platform_staff_require('team', true);
  PERFORM set_config('app.platform_staff', 'on', true);
  DELETE FROM public.platform_invitations WHERE id = p_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 1 THEN PERFORM public.platform_staff_log(actor, 'staff.invite.revoke', 'invitation', p_id::text, NULL); END IF;
  PERFORM set_config('app.platform_staff', '', true);
  RETURN n = 1;
END $$;
--> statement-breakpoint
-- The invited person, signed in with that verified address. Once; not for someone already on the team; void if the owner who invited is no longer one.
-- Nothing else opens until the second check is set up. NULL for every refusal, so a link tells nothing.
CREATE FUNCTION public.platform_team_accept(p_hash text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); invite public.platform_invitations;
BEGIN
  IF actor IS NULL OR public.platform_session_at() IS NULL OR NOT public.account_lock_present(actor) THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('platform-owners', 0));
  PERFORM set_config('app.platform_staff', 'on', true);
  SELECT * INTO invite FROM public.platform_invitations WHERE token_hash = p_hash AND expires_at > now() FOR UPDATE;
  IF invite.id IS NULL OR public.platform_staff_role(actor) IS NOT NULL OR public.platform_staff_role(invite.invited_by) IS DISTINCT FROM 'owner'
     OR NOT EXISTS (SELECT FROM public.users u WHERE u.id = actor AND u.email_verified AND lower(u.email) = invite.email) THEN
    PERFORM set_config('app.platform_staff', '', true);
    RETURN NULL;
  END IF;
  PERFORM set_config('app.platform_staff', 'on', true);
  INSERT INTO public.platform_staff(user_id, role, granted_by) VALUES (actor, invite.role, invite.invited_by)
    ON CONFLICT (user_id) DO UPDATE SET role = excluded.role, granted_by = excluded.granted_by, created_at = now(), revoked_at = NULL, setup_token_hash = NULL, setup_expires_at = NULL;
  DELETE FROM public.platform_invitations WHERE id = invite.id;
  PERFORM public.platform_staff_log(actor, 'staff.join', 'invitation', invite.id::text, NULL);
  PERFORM set_config('app.platform_staff', '', true);
  RETURN invite.role;
END $$;
--> statement-breakpoint
-- Changing someone, never oneself. Each takes the owners lock and then asks again, so two owners cannot remove each other at once.
CREATE FUNCTION public.platform_team_change(p_need_self text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('platform-owners', 0));
  PERFORM public.platform_staff_require('team', true);
  IF p_need_self IS NULL OR p_need_self = actor THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.platform_staff', 'on', true);
  RETURN actor;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_team_role(p_user text, p_role text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text; n integer;
BEGIN
  PERFORM public.platform_staff_require('team', true);
  actor := public.platform_team_change(p_user);
  IF p_role IS NULL OR p_role NOT IN ('owner','admin','helper') THEN RAISE EXCEPTION 'invalid role'; END IF;
  UPDATE public.platform_staff SET role = p_role, granted_by = actor WHERE user_id = p_user AND revoked_at IS NULL AND role <> p_role;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.platform_staff', 'on', true);
  IF n = 1 THEN
    DELETE FROM public.platform_second_checks WHERE user_id = p_user;
    PERFORM public.platform_staff_log(actor, 'staff.role.' || p_role, 'user', p_user, NULL);
  END IF;
  PERFORM set_config('app.platform_staff', '', true);
  RETURN n = 1;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_team_remove(p_user text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text; n integer;
BEGIN
  PERFORM public.platform_staff_require('team', true);
  actor := public.platform_team_change(p_user);
  UPDATE public.platform_staff SET revoked_at = now() WHERE user_id = p_user AND revoked_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.platform_staff', 'on', true);
  IF n = 1 THEN
    DELETE FROM public.sessions WHERE user_id = p_user;
    PERFORM public.platform_staff_log(actor, 'staff.revoke', 'user', p_user, NULL);
  END IF;
  PERFORM set_config('app.platform_staff', '', true);
  RETURN n = 1;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_team_reset(p_user text, p_hash text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text; target text;
BEGIN
  PERFORM public.platform_staff_require('team', true);
  actor := public.platform_team_change(p_user);
  target := public.platform_staff_role(p_user);
  -- Another owner's is reset by the operations script only.
  IF p_hash IS NULL OR target IS NULL OR target = 'owner' THEN PERFORM set_config('app.platform_staff', '', true); RETURN false; END IF;
  PERFORM public.platform_reset_member(p_user, p_hash);
  PERFORM public.platform_staff_log(actor, 'staff.check.reset', 'user', p_user, NULL);
  PERFORM set_config('app.platform_staff', '', true);
  RETURN true;
END $$;
--> statement-breakpoint
-- After a reset, setting up needs the owner's link as well: a mailbox alone is not enough.
DROP FUNCTION public.platform_check_enrol(text,text,text,bigint,jsonb,text,bigint,text[]);--> statement-breakpoint
CREATE FUNCTION public.platform_check_enrol(p_method text, p_credential text, p_public_key text, p_counter bigint, p_transports jsonb, p_secret text, p_step bigint, p_recovery_hashes text[], p_setup_hash text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.platform_check_actor(); first boolean; member public.platform_staff;
BEGIN
  SELECT * INTO member FROM public.platform_staff s WHERE s.user_id = actor;
  IF member.setup_token_hash IS NOT NULL AND (p_setup_hash IS DISTINCT FROM member.setup_token_hash OR member.setup_expires_at <= now()) THEN
    RAISE EXCEPTION 'setup link required' USING ERRCODE = 'P0001';
  END IF;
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
  IF member.setup_token_hash IS NOT NULL THEN UPDATE public.platform_staff SET setup_token_hash = NULL, setup_expires_at = NULL WHERE user_id = actor; END IF;
  PERFORM public.platform_check_mark(actor, 'setup');
  PERFORM public.platform_staff_log(actor, 'staff.check.added', 'method', p_method, NULL);
  PERFORM set_config('app.platform_staff', '', true);
  RETURN first;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_owners_lock(), public.platform_keep_an_owner(), public.platform_reset_member(text,text), public.platform_staff_reset(text,text,text), public.platform_team_list(),
  public.platform_team_invite(text,text,text), public.platform_team_invitation_revoke(uuid), public.platform_team_accept(text), public.platform_team_change(text), public.platform_team_role(text,text),
  public.platform_team_remove(text), public.platform_team_reset(text,text), public.platform_check_enrol(text,text,text,bigint,jsonb,text,bigint,text[],text) FROM PUBLIC, harvest_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_team_list(), public.platform_team_invite(text,text,text), public.platform_team_invitation_revoke(uuid), public.platform_team_accept(text), public.platform_team_role(text,text),
  public.platform_team_remove(text), public.platform_team_reset(text,text), public.platform_check_enrol(text,text,text,bigint,jsonb,text,bigint,text[],text) TO harvest_app;
--> statement-breakpoint
-- With the role goes what the person invited: nobody can use those links, and the addresses are not kept.
CREATE OR REPLACE FUNCTION public.platform_staff_forget() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.platform_staff', true);
BEGIN
  PERFORM set_config('app.platform_staff', 'on', true);
  DELETE FROM public.platform_second_checks WHERE user_id = OLD.user_id;
  DELETE FROM public.platform_passkeys WHERE user_id = OLD.user_id;
  DELETE FROM public.platform_authenticators WHERE user_id = OLD.user_id;
  DELETE FROM public.platform_recovery_codes WHERE user_id = OLD.user_id;
  DELETE FROM public.platform_check_attempts WHERE user_id = OLD.user_id;
  DELETE FROM public.platform_invitations WHERE invited_by = OLD.user_id;
  PERFORM set_config('app.platform_staff', coalesce(prior, ''), true);
  RETURN NULL;
END $$;
