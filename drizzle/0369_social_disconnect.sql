CREATE TABLE "social_releases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"external_account_ref" text NOT NULL,
	"credential_envelope" jsonb NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"next_try_at" timestamp with time zone DEFAULT now() NOT NULL,
	"gave_up_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "social_approval_notices" DROP CONSTRAINT "social_approval_notices_kind";--> statement-breakpoint
ALTER TABLE "social_approval_notices" ALTER COLUMN "approval_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "social_releases" ADD CONSTRAINT "social_releases_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "social_releases_account_idx" ON "social_releases" USING btree ("provider","external_account_ref");--> statement-breakpoint
CREATE INDEX "social_releases_due_idx" ON "social_releases" USING btree ("next_try_at");--> statement-breakpoint
ALTER TABLE "social_approval_notices" ADD CONSTRAINT "social_approval_notices_kind" CHECK ("social_approval_notices"."kind" in ('requested','approved','rejected','release_failed') and ("social_approval_notices"."kind" = 'release_failed') = ("social_approval_notices"."approval_id" is null));--> statement-breakpoint
-- Disconnect. A revoked connection is unusable at once (the app and the workers already ask for an active one); what is left is telling the provider.
-- Whatever revokes a connection leaves a release row, the posting worker tries the provider with growing waits, and after the last try the ministry's
-- owners and admins are told in the app. Connecting the same account again drops the row, so a late try never removes the new connection.
ALTER TABLE public.social_releases ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.social_releases FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.social_releases FROM PUBLIC, harvest_app;--> statement-breakpoint
-- The definers below run as the migration owner under forced row security: their own policies, open only while they say so.
DO $$ DECLARE open text := $on$ current_setting('app.social_release', true) = 'on' $on$; BEGIN
  EXECUTE format('CREATE POLICY social_releases_owner ON public.social_releases TO %I USING (%s) WITH CHECK (%s)', current_user, open, open);
  EXECUTE format('CREATE POLICY social_release_connections ON public.social_connections FOR SELECT TO %I USING (%s)', current_user, open);
  EXECUTE format('CREATE POLICY social_release_members ON public.workspace_members FOR SELECT TO %I USING (%s)', current_user, open);
  EXECUTE format('CREATE POLICY social_release_notices ON public.social_approval_notices TO %I USING (%s) WITH CHECK (%s)', current_user, open, open);
END $$;--> statement-breakpoint
DO $$ DECLARE fn text; def text; anchor constant text := quote_literal('app.author_read') || ',';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, anchor, '')) <> length(anchor) OR position('app.social_release' IN def) > 0 THEN
      RAISE EXCEPTION 'social disconnect: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, anchor, anchor || quote_literal('app.social_release') || ',');
  END LOOP;
END $$;--> statement-breakpoint
CREATE FUNCTION public.social_note_release() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.social_release', true);
BEGIN
  PERFORM set_config('app.social_release', 'on', true);
  IF TG_OP = 'INSERT' THEN
    DELETE FROM public.social_releases r WHERE r.provider = NEW.provider AND r.external_account_ref = NEW.external_account_ref;
  -- Only for a disconnect asked for here: an account the provider itself reports as gone has nothing to remove.
  ELSIF NEW.status = 'revoked' AND OLD.status <> 'revoked' AND NEW.health_code = 'removed_by_ministry' THEN
    INSERT INTO public.social_releases (tenant_id, connection_id, provider, external_account_ref, credential_envelope)
      VALUES (NEW.tenant_id, NEW.id, NEW.provider, NEW.external_account_ref, NEW.credential_envelope)
      ON CONFLICT (provider, external_account_ref) DO NOTHING;
  END IF;
  PERFORM set_config('app.social_release', coalesce(prior, ''), true);
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.social_note_release() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER social_note_release AFTER INSERT OR UPDATE OF status ON public.social_connections FOR EACH ROW EXECUTE FUNCTION public.social_note_release();--> statement-breakpoint
-- For the posting worker only (it holds the provider credential). A claimed row is not handed out again until its wait is over.
CREATE FUNCTION public.social_release_claim(p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.social_release', true); result jsonb;
BEGIN
  PERFORM set_config('app.social_release', 'on', true);
  WITH due AS (
    SELECT r.id FROM public.social_releases r WHERE r.gave_up_at IS NULL AND r.next_try_at <= now()
      AND NOT EXISTS (SELECT 1 FROM public.social_connections c WHERE c.provider = r.provider AND c.external_account_ref = r.external_account_ref AND c.status <> 'revoked')
      ORDER BY r.next_try_at, r.id LIMIT greatest(0, least(p_limit, 100)) FOR UPDATE OF r SKIP LOCKED
  ), claimed AS (
    UPDATE public.social_releases r SET tries = r.tries + 1,
      next_try_at = now() + (ARRAY[interval '1 minute', interval '10 minutes', interval '1 hour', interval '6 hours', interval '1 day', interval '2 days'])[least(r.tries + 1, 6)]
      FROM due WHERE r.id = due.id RETURNING r.*
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'tenantId', tenant_id, 'connectionId', connection_id, 'provider', provider,
    'accountRef', external_account_ref, 'envelope', credential_envelope)), '[]'::jsonb) INTO result FROM claimed;
  PERFORM set_config('app.social_release', coalesce(prior, ''), true);
  RETURN result;
END $$;--> statement-breakpoint
CREATE FUNCTION public.social_release_finish(p_id uuid, p_confirmed boolean) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.social_release', true); note public.social_releases%ROWTYPE; outcome text := 'waiting';
BEGIN
  PERFORM set_config('app.social_release', 'on', true);
  SELECT * INTO note FROM public.social_releases r WHERE r.id = p_id FOR UPDATE;
  IF NOT FOUND THEN outcome := 'gone';
  ELSIF p_confirmed THEN
    DELETE FROM public.social_releases r WHERE r.id = p_id; outcome := 'removed';
  ELSIF note.tries >= 6 AND note.gave_up_at IS NULL THEN
    UPDATE public.social_releases r SET gave_up_at = now() WHERE r.id = p_id; outcome := 'gave_up';
    INSERT INTO public.social_approval_notices (tenant_id, recipient_user_id, kind)
      SELECT note.tenant_id, m.user_id, 'release_failed' FROM public.workspace_members m WHERE m.tenant_id = note.tenant_id
        AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin');
  END IF;
  PERFORM set_config('app.social_release', coalesce(prior, ''), true);
  RETURN outcome;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.social_release_claim(integer), public.social_release_finish(uuid, boolean) FROM PUBLIC, harvest_app;--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN
    GRANT EXECUTE ON FUNCTION public.social_release_claim(integer), public.social_release_finish(uuid, boolean) TO harvest_worker;
  END IF;
END $$;--> statement-breakpoint
-- A post that loses its only account goes back to being a draft. Allowed only while the disconnect says so and nothing of the post was or is being sent.
CREATE OR REPLACE FUNCTION public.guard_social_publish_record() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE unsent boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.version <> 1 OR NEW.created_by IS DISTINCT FROM nullif(current_setting('app.user_id', true), '') THEN
      RAISE EXCEPTION 'invalid social publish record creator';
    END IF;
    IF TG_TABLE_NAME = 'social_drafts' THEN
      IF NEW.status <> 'draft' OR NEW.review_hash IS NOT NULL THEN RAISE EXCEPTION 'invalid initial draft'; END IF;
    ELSIF NEW.archived_at IS NOT NULL THEN RAISE EXCEPTION 'invalid initial schedule';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.tenant_id, NEW.id, NEW.created_by, NEW.created_at)
    IS DISTINCT FROM (OLD.tenant_id, OLD.id, OLD.created_by, OLD.created_at) OR NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'invalid social publish version';
  END IF;
  IF TG_TABLE_NAME = 'social_drafts' THEN
    IF current_setting('app.social_disconnect', true) = 'on' THEN
      unsent := NOT EXISTS (SELECT 1 FROM public.social_posts p WHERE p.tenant_id = OLD.tenant_id AND p.draft_id = OLD.id AND p.status <> 'cancelled');
    END IF;
    IF OLD.status = 'cancelled' OR (OLD.status = 'submitted' AND NEW.status = 'draft' AND NOT unsent)
      OR (OLD.status <> 'draft' AND NEW.document IS DISTINCT FROM OLD.document AND NOT unsent)
      OR (NEW.document IS DISTINCT FROM OLD.document AND NEW.review_hash IS NOT NULL) THEN
      RAISE EXCEPTION 'invalid draft transition';
    END IF;
  ELSIF OLD.archived_at IS NOT NULL OR NEW.platform IS DISTINCT FROM OLD.platform THEN
    RAISE EXCEPTION 'invalid schedule transition';
  END IF;
  RETURN NEW;
END $$;
