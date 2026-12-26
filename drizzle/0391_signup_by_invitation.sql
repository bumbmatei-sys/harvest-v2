CREATE TABLE "signup_allowlist" (
	"email" text PRIMARY KEY NOT NULL,
	"added_by" text NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signup_allowlist_email" CHECK ("signup_allowlist"."email" = lower(btrim("signup_allowlist"."email")) and length("signup_allowlist"."email") between 3 and 320)
);
--> statement-breakpoint
-- Sign-up by invitation (U01-12). The app gets no grant on the list: it may only ask whether one address may sign up, which changes nothing.
DO $$
DECLARE held text;
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_app') THEN REVOKE ALL ON public.signup_allowlist FROM harvest_app; END IF;
  REVOKE ALL ON public.signup_allowlist FROM PUBLIC;
  ALTER TABLE public.signup_allowlist ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.signup_allowlist FORCE ROW LEVEL SECURITY;
  EXECUTE format('CREATE POLICY signup_list_owner ON public.signup_allowlist TO %I USING (current_setting(''app.signup_check'', true) = ''on'') WITH CHECK (current_setting(''app.signup_check'', true) = ''on'')', current_user);
  FOREACH held IN ARRAY ARRAY['workspace_invitations', 'community_invites', 'volunteer_invitations', 'campaign_draft_invitations'] LOOP
    EXECUTE format('CREATE POLICY signup_check_read ON public.%I FOR SELECT TO %I USING (current_setting(''app.signup_check'', true) = ''on'')', held, current_user);
  END LOOP;
END $$;--> statement-breakpoint
CREATE FUNCTION public.signup_allowed(p_email text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.signup_check', true), '');
  wanted text := lower(btrim(coalesce(p_email, '')));
  allowed boolean;
BEGIN
  PERFORM set_config('app.signup_check', 'on', true);
  allowed := EXISTS (SELECT FROM public.users u WHERE lower(u.email) = wanted)
    OR EXISTS (SELECT FROM public.signup_allowlist a WHERE a.email = wanted)
    OR EXISTS (SELECT FROM public.workspace_invitations i WHERE i.email = wanted AND i.status = 'pending' AND i.expires_at > now())
    OR EXISTS (SELECT FROM public.campaign_draft_invitations i WHERE lower(i.email) = wanted AND i.status = 'pending' AND i.expires_at > now())
    OR EXISTS (SELECT FROM public.community_invites i WHERE i.email_hash = encode(sha256(convert_to(wanted, 'UTF8')), 'hex') AND i.redeemed_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now())
    OR EXISTS (SELECT FROM public.volunteer_invitations i WHERE i.email = wanted AND i.status = 'pending' AND i.expires_at > now());
  PERFORM set_config('app.signup_check', previous, true);
  RETURN allowed;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.signup_allowed(text) FROM PUBLIC;--> statement-breakpoint
-- Whether the signed-in person is on Harvest's list: only they may start a ministry while sign-up is by invitation.
CREATE FUNCTION public.signup_listed() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.signup_check', true), '');
  listed boolean;
BEGIN
  PERFORM set_config('app.signup_check', 'on', true);
  listed := EXISTS (SELECT FROM public.users u JOIN public.signup_allowlist a ON a.email = lower(u.email) WHERE u.id = nullif(current_setting('app.user_id', true), ''));
  PERFORM set_config('app.signup_check', previous, true);
  RETURN listed;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.signup_listed() FROM PUBLIC;--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_app') THEN GRANT EXECUTE ON FUNCTION public.signup_allowed(text), public.signup_listed() TO harvest_app; END IF;
END $$;--> statement-breakpoint
-- The new flag is cleared by every scope reset, like the other definer flags.
DO $$ DECLARE fn text; def text; anchor constant text := quote_literal('app.access_target') || ',';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, anchor, '')) <> length(anchor) OR position('app.signup_check' IN def) > 0 THEN
      RAISE EXCEPTION 'sign-up by invitation: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, anchor, anchor || quote_literal('app.signup_check') || ',');
  END LOOP;
END $$;--> statement-breakpoint
-- A person who deletes their account leaves the list too.
DO $$
DECLARE definition text; patched text;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.email_change_requests WHERE user_id = actor;', $s$PERFORM set_config('app.signup_check', 'on', true);
  DELETE FROM public.signup_allowlist WHERE email = pg_catalog.lower(pg_catalog.btrim(old_email));
  PERFORM set_config('app.signup_check', '', true);
  DELETE FROM public.email_change_requests WHERE user_id = actor;$s$);
  IF definition = patched THEN RAISE EXCEPTION 'sign-up by invitation: missing account deletion anchor'; END IF;
  EXECUTE patched;
END $$;
