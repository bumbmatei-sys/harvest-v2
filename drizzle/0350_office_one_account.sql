CREATE TABLE "office_releases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"owner_user_id" text NOT NULL,
	"provider" text NOT NULL,
	"platform" text NOT NULL,
	"profile_ref" text NOT NULL,
	"kind" text NOT NULL,
	"external_account_ref" text,
	"handoff_ref" text,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"next_try_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "office_release_shape" CHECK ("office_releases"."external_account_ref" is not null or "office_releases"."handoff_ref" is not null)
);
--> statement-breakpoint
DROP INDEX "office_connection_provider_account_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "office_release_account_idx" ON "office_releases" USING btree ("provider","external_account_ref") WHERE "office_releases"."external_account_ref" is not null;--> statement-breakpoint
CREATE INDEX "office_release_due_idx" ON "office_releases" USING btree ("next_try_at");--> statement-breakpoint
CREATE INDEX "office_connection_provider_account_idx" ON "office_connections" USING btree ("provider","external_account_ref") WHERE "office_connections"."platform" is not null;--> statement-breakpoint
-- One Office account, several uses (docs/superpowers/specs/2026-12-24-external-connections-entitlement-design.md §3): one person's Google or Microsoft
-- account may serve mail, calendar and files; it never serves two people or two ministries. And nothing is forgotten: whatever removes the last use
-- of an account (turning it off, leaving, being removed, losing the Office right, closing) leaves a release note that outlives the rows, and the
-- server disconnects it at the provider until the provider confirms.
ALTER TABLE public.office_releases ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.office_releases FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.office_releases FROM PUBLIC, harvest_app;--> statement-breakpoint
-- The definer functions below run as the migration owner, under forced row security: their own policies, open only while they say so.
DO $$ DECLARE open text := $on$ current_setting('app.office_release', true) = 'on' $on$; BEGIN
  EXECUTE format('CREATE POLICY office_releases_owner ON public.office_releases TO %I USING (%s) WITH CHECK (%s)', current_user, open, open);
  EXECUTE format('CREATE POLICY office_release_connections_read ON public.office_connections FOR SELECT TO %I USING (%s)', current_user, open);
  EXECUTE format('CREATE POLICY office_release_connections_delete ON public.office_connections FOR DELETE TO %I USING (%s)', current_user, open);
  EXECUTE format('CREATE POLICY office_release_attempts_read ON public.office_connect_attempts FOR SELECT TO %I USING (%s)', current_user, open);
  EXECUTE format('CREATE POLICY office_release_attempts_delete ON public.office_connect_attempts FOR DELETE TO %I USING (%s)', current_user, open);
END $$;--> statement-breakpoint
CREATE FUNCTION public.office_one_account() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.office_release', true); taken boolean;
BEGIN
  IF NEW.platform IS NULL THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('office-account:' || NEW.provider || ':' || NEW.external_account_ref, 0));
  PERFORM set_config('app.office_release', 'on', true);
  SELECT EXISTS (SELECT 1 FROM public.office_connections c WHERE c.provider = NEW.provider AND c.external_account_ref = NEW.external_account_ref
      AND c.platform IS NOT NULL AND (c.tenant_id, c.owner_user_id) IS DISTINCT FROM (NEW.tenant_id, NEW.owner_user_id))
    OR EXISTS (SELECT 1 FROM public.office_releases r WHERE r.provider = NEW.provider AND r.external_account_ref = NEW.external_account_ref
      AND (r.tenant_id, r.owner_user_id) IS DISTINCT FROM (NEW.tenant_id, NEW.owner_user_id)) INTO taken;
  -- The person's own account is in use again: nothing is left to release.
  IF NOT taken THEN DELETE FROM public.office_releases r WHERE r.provider = NEW.provider AND r.external_account_ref = NEW.external_account_ref; END IF;
  PERFORM set_config('app.office_release', coalesce(prior, ''), true);
  IF taken THEN RAISE EXCEPTION 'office account belongs to someone else' USING ERRCODE = '23505', CONSTRAINT = 'office_connection_provider_account_idx'; END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.office_one_account() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER office_one_account BEFORE INSERT ON public.office_connections FOR EACH ROW EXECUTE FUNCTION public.office_one_account();--> statement-breakpoint
CREATE FUNCTION public.office_note_connection() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.office_release', true);
BEGIN
  IF OLD.platform IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.office_release', 'on', true);
  IF NOT EXISTS (SELECT 1 FROM public.office_connections c WHERE c.provider = OLD.provider AND c.external_account_ref = OLD.external_account_ref AND c.platform IS NOT NULL) THEN
    INSERT INTO public.office_releases (tenant_id, owner_user_id, provider, platform, profile_ref, kind, external_account_ref)
      VALUES (OLD.tenant_id, OLD.owner_user_id, OLD.provider, OLD.platform, OLD.profile_ref, OLD.kind, OLD.external_account_ref)
      ON CONFLICT DO NOTHING;
  END IF;
  PERFORM set_config('app.office_release', coalesce(prior, ''), true);
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.office_note_connection() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER office_note_connection AFTER DELETE ON public.office_connections FOR EACH ROW EXECUTE FUNCTION public.office_note_connection();--> statement-breakpoint
-- An attempt that goes without having connected may still be finished at the provider: its handoff is watched until it ends.
CREATE FUNCTION public.office_note_attempt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.office_release', true);
BEGIN
  IF current_setting('app.office_attempt_done', true) = OLD.id::text THEN RETURN NULL; END IF;
  PERFORM set_config('app.office_release', 'on', true);
  INSERT INTO public.office_releases (tenant_id, owner_user_id, provider, platform, profile_ref, kind, handoff_ref, expires_at)
    VALUES (OLD.tenant_id, OLD.owner_user_id, OLD.provider, OLD.platform, OLD.profile_ref, OLD.kind, OLD.handoff_ref, OLD.expires_at);
  PERFORM set_config('app.office_release', coalesce(prior, ''), true);
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.office_note_attempt() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER office_note_attempt AFTER DELETE ON public.office_connect_attempts FOR EACH ROW EXECUTE FUNCTION public.office_note_attempt();--> statement-breakpoint
-- Someone who stays in the ministry but no longer holds the Office right (another role, or the area taken away) is the same as leaving, for their
-- Office accounts. Asked when the change commits, so a grant replaced within it counts as kept.
CREATE FUNCTION public.office_end_without_right() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid; who text; prior text := current_setting('app.office_release', true);
  prior_tenant text := current_setting('app.tenant_id', true); prior_access text := current_setting('app.access_tenant', true);
BEGIN
  IF TG_OP = 'DELETE' THEN t := OLD.tenant_id; who := OLD.user_id; ELSE t := NEW.tenant_id; who := NEW.user_id; END IF;
  PERFORM set_config('app.office_release', 'on', true);
  PERFORM set_config('app.tenant_id', t::text, true);
  PERFORM set_config('app.access_tenant', t::text, true);
  IF NOT EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = t AND m.user_id = who
      AND public.access_role(t, who, 'office', m.role_id) IN ('owner', 'admin')) THEN
    DELETE FROM public.office_connect_attempts WHERE tenant_id = t AND owner_user_id = who;
    DELETE FROM public.office_connections WHERE tenant_id = t AND owner_user_id = who;
  END IF;
  PERFORM set_config('app.office_release', coalesce(prior, ''), true);
  PERFORM set_config('app.tenant_id', coalesce(prior_tenant, ''), true);
  PERFORM set_config('app.access_tenant', coalesce(prior_access, ''), true);
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.office_end_without_right() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE CONSTRAINT TRIGGER office_end_without_right AFTER UPDATE OF role_id ON public.workspace_members
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.office_end_without_right();--> statement-breakpoint
CREATE CONSTRAINT TRIGGER office_end_without_area AFTER UPDATE OR DELETE ON public.workspace_member_access
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.office_end_without_right();--> statement-breakpoint
-- For the server's release job only (it holds the provider credential). A claimed note is not handed out again until its wait is over.
CREATE FUNCTION public.office_release_claim(p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.office_release', true); result jsonb;
BEGIN
  PERFORM set_config('app.office_release', 'on', true);
  WITH due AS (
    SELECT r.id FROM public.office_releases r WHERE r.next_try_at <= now() ORDER BY r.next_try_at, r.id LIMIT greatest(0, least(p_limit, 100)) FOR UPDATE OF r SKIP LOCKED
  ), claimed AS (
    UPDATE public.office_releases r SET tries = r.tries + 1, next_try_at = now() + make_interval(mins => least(power(2, least(r.tries, 10))::int, 360))
      FROM due WHERE r.id = due.id RETURNING r.*
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'provider', c.provider, 'platform', c.platform, 'profileRef', c.profile_ref, 'kind', c.kind,
      'ref', c.external_account_ref, 'handoffRef', c.handoff_ref, 'expiresAt', c.expires_at,
      -- A newer attempt of the same person on this profile is still open: wait for it before touching the account.
      'open', EXISTS (SELECT 1 FROM public.office_connect_attempts a WHERE a.profile_ref = c.profile_ref AND a.expires_at > now()))), '[]'::jsonb)
    INTO result FROM claimed c;
  PERFORM set_config('app.office_release', coalesce(prior, ''), true);
  RETURN result;
END $$;--> statement-breakpoint
-- True when a live connection uses the account: it is never disconnected then. Asked under the account's lock, held to the end of the transaction.
CREATE FUNCTION public.office_account_in_use(p_provider text, p_ref text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.office_release', true); used boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('office-account:' || p_provider || ':' || p_ref, 0));
  PERFORM set_config('app.office_release', 'on', true);
  SELECT EXISTS (SELECT 1 FROM public.office_connections c WHERE c.provider = p_provider AND c.external_account_ref = p_ref AND c.platform IS NOT NULL) INTO used;
  PERFORM set_config('app.office_release', coalesce(prior, ''), true);
  RETURN used;
END $$;--> statement-breakpoint
CREATE FUNCTION public.office_release_done(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.office_release', true);
BEGIN
  PERFORM set_config('app.office_release', 'on', true);
  DELETE FROM public.office_releases WHERE id = p_id;
  PERFORM set_config('app.office_release', coalesce(prior, ''), true);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.office_release_claim(integer), public.office_account_in_use(text, text), public.office_release_done(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.office_release_claim(integer), public.office_account_in_use(text, text), public.office_release_done(uuid) TO harvest_app;

--> statement-breakpoint
-- The flag of the release functions is cleared by every scope reset, like the other definer flags.
DO $$ DECLARE definition text; patched text; anchor text := quote_literal('app.access_target') || ','; BEGIN
  FOREACH definition IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    patched := pg_get_functiondef(definition::regprocedure);
    IF length(patched) - length(replace(patched, anchor, '')) <> length(anchor) THEN RAISE EXCEPTION 'office releases: unexpected body of %', definition; END IF;
    EXECUTE replace(patched, anchor, anchor || quote_literal('app.office_release') || ',');
  END LOOP;
END $$;
