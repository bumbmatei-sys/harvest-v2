CREATE TABLE "community_member_invite_links" (
	"tenant_id" uuid NOT NULL,
	"community_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"generation" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_member_invite_links_tenant_id_community_id_user_id_pk" PRIMARY KEY("tenant_id","community_id","user_id"),
	CONSTRAINT "community_member_invite_token_hash" CHECK ("community_member_invite_links"."token_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "community_member_invite_referrals" (
	"tenant_id" uuid NOT NULL,
	"community_id" uuid NOT NULL,
	"invitee_id" text NOT NULL,
	"inviter_id" text NOT NULL,
	"application_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_member_invite_referrals_tenant_id_community_id_invitee_id_pk" PRIMARY KEY("tenant_id","community_id","invitee_id"),
	CONSTRAINT "community_member_invite_referral_distinct_people" CHECK ("community_member_invite_referrals"."invitee_id" <> "community_member_invite_referrals"."inviter_id")
);
--> statement-breakpoint
ALTER TABLE "communities" ADD COLUMN "member_invites_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "community_member_invite_links" ADD CONSTRAINT "community_member_invite_membership_fk" FOREIGN KEY ("tenant_id","community_id","user_id") REFERENCES "public"."community_memberships"("tenant_id","community_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_member_invite_referrals" ADD CONSTRAINT "community_member_invite_referrals_invitee_id_users_id_fk" FOREIGN KEY ("invitee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_member_invite_referrals" ADD CONSTRAINT "community_member_invite_referrals_application_id_community_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."community_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_member_invite_referrals" ADD CONSTRAINT "community_member_invite_referral_inviter_fk" FOREIGN KEY ("tenant_id","community_id","inviter_id") REFERENCES "public"."community_memberships"("tenant_id","community_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "community_member_invite_hash_idx" ON "community_member_invite_links" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "community_member_invite_referral_inviter_idx" ON "community_member_invite_referrals" USING btree ("tenant_id","community_id","inviter_id");--> statement-breakpoint
CREATE INDEX "community_member_invite_referral_application_idx" ON "community_member_invite_referrals" USING btree ("application_id");
--> statement-breakpoint
DO $$
DECLARE relation_name text; subject text;
BEGIN
  FOREACH relation_name IN ARRAY ARRAY['community_member_invite_links', 'community_member_invite_referrals'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation_name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', relation_name);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, harvest_app', relation_name);
    EXECUTE format($policy$CREATE POLICY member_invite_scope ON public.%I TO %I
      USING (tenant_id::text = current_setting('app.community_definer_tenant', true)
        AND community_id::text = current_setting('app.member_invite_community', true))
      WITH CHECK (tenant_id::text = current_setting('app.community_definer_tenant', true)
        AND community_id::text = current_setting('app.member_invite_community', true))$policy$, relation_name, current_user);
    subject := CASE relation_name WHEN 'community_member_invite_links' THEN 'user_id'
      ELSE 'invitee_id' END;
    EXECUTE format($policy$CREATE POLICY member_invite_export ON public.%I FOR SELECT TO %I
      USING (current_setting('app.account_export', true) = 'on'
        AND %I = nullif(current_setting('app.user_id', true), ''))$policy$, relation_name, current_user, subject);
  END LOOP;
  EXECUTE format($policy$CREATE POLICY member_invite_export_inviter ON public.community_member_invite_referrals FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on'
      AND inviter_id = nullif(current_setting('app.user_id', true), ''))$policy$, current_user);
  EXECUTE format($policy$CREATE POLICY member_invite_settings_owner ON public.communities FOR UPDATE TO %I
    USING (tenant_id::text = current_setting('app.community_definer_tenant', true)
      AND id::text = current_setting('app.member_invite_community', true))
    WITH CHECK (tenant_id::text = current_setting('app.community_definer_tenant', true)
      AND id::text = current_setting('app.member_invite_community', true))$policy$, current_user);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.community_member_invite_link_impl(p_slug text, p_action text, p_generation uuid, p_hash text, p_enabled boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor text := nullif(current_setting('app.user_id', true), '');
  c public.communities;
  role_name text;
  chosen uuid;
  stored text;
  total integer;
BEGIN
  IF actor IS NULL OR p_action NOT IN ('get', 'reset', 'settings') THEN RETURN NULL; END IF;
  PERFORM set_config('app.community_resolve_slug', p_slug, true);
  SELECT * INTO c FROM public.communities WHERE slug = p_slug AND status = 'published';
  IF NOT FOUND OR public.community_harvest_hidden(c.id) THEN RETURN NULL; END IF;
  PERFORM set_config('app.community_definer_tenant', c.tenant_id::text, true);
  PERFORM set_config('app.member_invite_community', c.id::text, true);
  -- Reset and settings serialize on the community row; get only shares it, so a switch-off cannot interleave with a new link.
  IF p_action = 'get' THEN
    SELECT * INTO c FROM public.communities WHERE tenant_id = c.tenant_id AND id = c.id FOR SHARE;
  ELSE
    SELECT * INTO c FROM public.communities WHERE tenant_id = c.tenant_id AND id = c.id FOR NO KEY UPDATE;
  END IF;
  SELECT role INTO role_name FROM public.community_memberships
    WHERE tenant_id = c.tenant_id AND community_id = c.id AND user_id = actor AND status = 'active';
  IF role_name IS NULL OR c.status <> 'published' OR NOT public.community_user_can_read(c.tenant_id, c.id, actor) THEN RETURN NULL; END IF;
  IF p_action = 'settings' THEN
    IF role_name NOT IN ('owner', 'admin') THEN RETURN jsonb_build_object('outcome', 'forbidden'); END IF;
    IF p_enabled IS NULL THEN RETURN NULL; END IF;
    UPDATE public.communities SET member_invites_enabled = p_enabled WHERE tenant_id = c.tenant_id AND id = c.id;
    IF NOT p_enabled THEN
      DELETE FROM public.community_member_invite_links WHERE tenant_id = c.tenant_id AND community_id = c.id;
    END IF;
    RETURN jsonb_build_object('enabled', p_enabled);
  END IF;
  IF NOT (c.allow_invite AND c.member_invites_enabled) THEN RETURN jsonb_build_object('outcome', 'disabled'); END IF;
  SELECT generation, token_hash INTO chosen, stored FROM public.community_member_invite_links
    WHERE tenant_id = c.tenant_id AND community_id = c.id AND user_id = actor;
  IF chosen IS NULL OR p_action = 'reset' THEN
    INSERT INTO public.community_member_invite_links (tenant_id, community_id, user_id, generation, token_hash)
    VALUES (c.tenant_id, c.id, actor, p_generation, p_hash)
    ON CONFLICT (tenant_id, community_id, user_id) DO UPDATE
      SET generation = excluded.generation, token_hash = excluded.token_hash, updated_at = now()
    RETURNING generation, token_hash INTO chosen, stored;
  END IF;
  SELECT count(*) INTO total FROM public.community_member_invite_referrals
    WHERE tenant_id = c.tenant_id AND community_id = c.id AND inviter_id = actor AND application_id IS NULL;
  -- The caller derives the link from the generation and compares its hash, so a rotated signing key regenerates the link instead of
  -- handing out a dead one.
  RETURN jsonb_build_object('generation', chosen, 'tokenHash', stored, 'count', total);
END $$;
REVOKE ALL ON FUNCTION public.community_member_invite_link_impl(text,text,uuid,text,boolean) FROM PUBLIC;
CREATE FUNCTION public.community_member_invite_link(p_slug text, p_action text, p_generation uuid, p_hash text, p_enabled boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  result := public.community_member_invite_link_impl(p_slug, p_action, p_generation, p_hash, p_enabled);
  PERFORM public.community_definer_reset();
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.community_member_invite_link(text,text,uuid,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_member_invite_link(text,text,uuid,text,boolean) TO harvest_app;
--> statement-breakpoint
CREATE FUNCTION public.community_member_inviter(p_tenant uuid, p_community uuid, p_hash text, p_lock boolean)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE inviter text; prior_community text := current_setting('app.member_invite_community', true);
BEGIN
  IF p_hash IS NULL OR p_hash !~ '^m:[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  PERFORM set_config('app.member_invite_community', p_community::text, true);
  IF p_lock THEN
    PERFORM FROM public.communities c WHERE c.tenant_id = p_tenant AND c.id = p_community AND c.status = 'published'
      AND c.allow_invite AND c.member_invites_enabled FOR SHARE;
    IF NOT FOUND THEN
      PERFORM set_config('app.member_invite_community', coalesce(prior_community, ''), true);
      RETURN NULL;
    END IF;
  END IF;
  SELECT l.user_id INTO inviter FROM public.community_member_invite_links l
    JOIN public.communities c ON c.tenant_id = l.tenant_id AND c.id = l.community_id
    WHERE l.tenant_id = p_tenant AND l.community_id = p_community AND l.token_hash = substring(p_hash FROM 3)
      AND c.allow_invite AND c.member_invites_enabled AND public.community_user_can_read(p_tenant, p_community, l.user_id);
  PERFORM set_config('app.member_invite_community', coalesce(prior_community, ''), true);
  RETURN inviter;
END $$;
REVOKE ALL ON FUNCTION public.community_member_inviter(uuid,uuid,text,boolean) FROM PUBLIC;
--> statement-breakpoint
-- Retain the canonical admission path and its existing targeted-invitation rules.
DO $$
DECLARE patch record; definition text; updated text;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ('public.community_public(text,text)',
      $a$    invited := EXISTS$a$,
      $b$    PERFORM set_config('app.community_definer_tenant', c.tenant_id::text, true);
    invited := (c.visibility <> 'hidden' AND public.community_member_inviter(c.tenant_id, c.id, p_invite_hash, false) IS NOT NULL) OR EXISTS$b$),
    ('public.community_enter(text,integer,integer,jsonb,boolean,text,uuid)',
      $a$  had_membership boolean;$a$,
      $b$  member_link boolean := coalesce(p_invite_hash LIKE 'm:%', false); application_id uuid;
  had_membership boolean;$b$),
    ('public.community_enter(text,integer,integer,jsonb,boolean,text,uuid)',
      $a$  IF via_invite THEN
    SELECT encode$a$,
      $b$  IF member_link THEN
    inviter := public.community_member_inviter(c.tenant_id, c.id, p_invite_hash, true);
    -- A member link is a referral, never an admission path of its own: a hidden community stays hidden, and the community's
    -- open or approval setting decides between joining and applying (docs/prd/harvest-communities.md, allowed paths).
    IF c.visibility = 'hidden' THEN PERFORM public.community_definer_reset(); RETURN 'not_found'; END IF;
    IF inviter IS NULL OR inviter = actor OR p_invite_id IS NOT NULL THEN
      PERFORM public.community_definer_reset(); RETURN 'invite_invalid';
    END IF;
    SELECT * INTO c FROM public.communities WHERE tenant_id = c.tenant_id AND id = c.id;
    IF NOT (c.allow_open OR c.allow_apply) THEN PERFORM public.community_definer_reset(); RETURN 'not_allowed'; END IF;
    via_invite := false;
  ELSIF via_invite THEN
    SELECT encode$b$),
    ('public.community_enter(text,integer,integer,jsonb,boolean,text,uuid)',
      $a$ON CONFLICT (community_id, user_id) WHERE status IN ('pending', 'info_requested') DO NOTHING;$a$,
      $b$ON CONFLICT (community_id, user_id) WHERE status IN ('pending', 'info_requested') DO NOTHING RETURNING id INTO application_id;$b$),
    ('public.community_enter(text,integer,integer,jsonb,boolean,text,uuid)',
      $a$    INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id) VALUES (c.tenant_id, actor, 'community.apply', c.id::text);$a$,
      $b$    IF member_link THEN
      PERFORM public.community_record_member_invite(c.tenant_id, c.id, actor, inviter, application_id);
      INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata)
        VALUES (c.tenant_id, actor, 'community.member_invite_apply', c.id::text, jsonb_build_object('inviter', inviter));
    ELSE
    INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id) VALUES (c.tenant_id, actor, 'community.apply', c.id::text);
    END IF;$b$),
    ('public.community_enter(text,integer,integer,jsonb,boolean,text,uuid)',
      $a$  INSERT INTO public.entitlements (tenant_id, user_id, resource_type, resource_id, source, granted_by)$a$,
      $b$  IF member_link THEN
    PERFORM public.community_record_member_invite(c.tenant_id, c.id, actor, inviter, NULL);
  END IF;
  INSERT INTO public.entitlements (tenant_id, user_id, resource_type, resource_id, source, granted_by)$b$),
    ('public.community_enter(text,integer,integer,jsonb,boolean,text,uuid)',
      $a$  INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id)
    VALUES (c.tenant_id, actor, CASE WHEN via_invite THEN 'community.invite_redeem' ELSE 'community.join' END, c.id::text);$a$,
      $b$  INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata)
    VALUES (c.tenant_id, actor, CASE WHEN member_link THEN 'community.member_invite_join' WHEN via_invite THEN 'community.invite_redeem' ELSE 'community.join' END,
      c.id::text, CASE WHEN member_link THEN jsonb_build_object('inviter', inviter) ELSE '{}'::jsonb END);$b$)
  ) AS changes(signature, before, after)
  LOOP
    definition := pg_get_functiondef(patch.signature::regprocedure);
    updated := replace(definition, patch.before, patch.after);
    IF length(updated) - length(definition) <> length(patch.after) - length(patch.before) THEN
      RAISE EXCEPTION 'expected one member invite insertion point in %', patch.signature;
    END IF;
    EXECUTE updated;
  END LOOP;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.community_record_member_invite(p_tenant uuid, p_community uuid, p_invitee text, p_inviter text, p_application uuid)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior_community text := current_setting('app.member_invite_community', true);
BEGIN
  PERFORM set_config('app.member_invite_community', p_community::text, true);
  INSERT INTO public.community_member_invite_referrals (tenant_id, community_id, invitee_id, inviter_id, application_id)
  VALUES (p_tenant, p_community, p_invitee, p_inviter, p_application)
  ON CONFLICT (tenant_id, community_id, invitee_id) DO UPDATE
    SET inviter_id = excluded.inviter_id, application_id = excluded.application_id, created_at = now()
    WHERE community_member_invite_referrals.application_id IS NOT NULL;
  PERFORM set_config('app.member_invite_community', coalesce(prior_community, ''), true);
END $$;
REVOKE ALL ON FUNCTION public.community_record_member_invite(uuid,uuid,text,text,uuid) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.community_member_invite_application_update() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous_tenant text := current_setting('app.community_definer_tenant', true);
  previous_community text := current_setting('app.member_invite_community', true);
BEGIN
  PERFORM set_config('app.community_definer_tenant', NEW.tenant_id::text, true);
  PERFORM set_config('app.member_invite_community', NEW.community_id::text, true);
  IF NEW.status = 'approved' THEN
    UPDATE public.community_member_invite_referrals SET application_id = NULL WHERE tenant_id = NEW.tenant_id
      AND community_id = NEW.community_id AND invitee_id = NEW.user_id AND application_id = NEW.id;
  ELSIF NEW.status IN ('declined', 'withdrawn') THEN
    DELETE FROM public.community_member_invite_referrals WHERE tenant_id = NEW.tenant_id
      AND community_id = NEW.community_id AND invitee_id = NEW.user_id AND application_id = NEW.id;
  END IF;
  PERFORM set_config('app.community_definer_tenant', coalesce(previous_tenant, ''), true);
  PERFORM set_config('app.member_invite_community', coalesce(previous_community, ''), true);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.community_member_invite_application_update() FROM PUBLIC;
CREATE TRIGGER community_member_invite_application_update AFTER UPDATE OF status ON public.community_applications
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.community_member_invite_application_update();
--> statement-breakpoint
CREATE FUNCTION public.community_member_invite_membership_end() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous_tenant text := current_setting('app.community_definer_tenant', true);
  previous_community text := current_setting('app.member_invite_community', true);
BEGIN
  IF TG_OP = 'UPDATE' AND (OLD.status <> 'active' OR NEW.status = 'active') THEN RETURN NEW; END IF;
  PERFORM set_config('app.community_definer_tenant', OLD.tenant_id::text, true);
  PERFORM set_config('app.member_invite_community', OLD.community_id::text, true);
  DELETE FROM public.community_member_invite_links WHERE tenant_id = OLD.tenant_id AND community_id = OLD.community_id AND user_id = OLD.user_id;
  DELETE FROM public.community_member_invite_referrals WHERE tenant_id = OLD.tenant_id AND community_id = OLD.community_id
    AND (invitee_id = OLD.user_id OR inviter_id = OLD.user_id);
  PERFORM set_config('app.community_definer_tenant', coalesce(previous_tenant, ''), true);
  PERFORM set_config('app.member_invite_community', coalesce(previous_community, ''), true);
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.community_member_invite_membership_end() FROM PUBLIC;
CREATE TRIGGER community_member_invite_membership_end AFTER UPDATE OF status OR DELETE ON public.community_memberships
  FOR EACH ROW EXECUTE FUNCTION public.community_member_invite_membership_end();
--> statement-breakpoint
DO $$ DECLARE definition text; patched text;
  anchor constant text := $anchor$  LOOP
    IF pg_catalog.jsonb_array_length(section) > cap$anchor$;
  sections constant text := $sections$    UNION ALL
    SELECT 'communityMemberInviteLinks', coalesce(jsonb_agg(x ORDER BY tenant_id, community_id), '[]') FROM (
      SELECT l.tenant_id, l.community_id, jsonb_build_object('ministryId', l.tenant_id, 'communityId', l.community_id, 'updatedAt', l.updated_at) x
      FROM public.community_member_invite_links l WHERE l.user_id = actor ORDER BY l.tenant_id, l.community_id LIMIT cap + 1) q
    UNION ALL
    SELECT 'communityMemberInviteReferrals', coalesce(jsonb_agg(x ORDER BY tenant_id, community_id, created_at), '[]') FROM (
      SELECT r.tenant_id, r.community_id, r.created_at, jsonb_build_object('ministryId', r.tenant_id, 'communityId', r.community_id,
        'direction', CASE WHEN r.inviter_id = actor THEN 'sent' ELSE 'received' END, 'joined', r.application_id IS NULL,
        'createdAt', r.created_at) x
      FROM public.community_member_invite_referrals r WHERE r.invitee_id = actor OR (r.inviter_id = actor AND r.application_id IS NULL)
      ORDER BY r.tenant_id, r.community_id, r.created_at LIMIT cap + 1) q
$sections$;
BEGIN
  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, anchor, sections || anchor);
  IF length(patched) - length(definition) <> length(sections) THEN RAISE EXCEPTION 'account_export: expected one section insertion point'; END IF;
  EXECUTE patched;
END $$;

--> statement-breakpoint
-- Leave no owner-policy flag active when shared definers switch scopes.
DO $$
DECLARE item record; definition text; patched text;
  anchor constant text := $anchor$'app.social_feed_hash'$anchor$;
  addition constant text := $flag$,'app.member_invite_community'$flag$;
BEGIN
  FOR item IN SELECT unnest(ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()']) AS signature LOOP
    definition := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(definition, anchor, anchor || addition);
    IF pg_catalog.length(patched) - pg_catalog.length(definition) <> pg_catalog.length(addition) THEN
      RAISE EXCEPTION 'expected one scope reset insertion point in %', item.signature;
    END IF;
    EXECUTE patched;
  END LOOP;
END $$;
