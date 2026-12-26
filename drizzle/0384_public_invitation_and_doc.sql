-- The invitation page says who invites and as what, only to the invited account, and "No, thank you" closes the invitation.
-- The shared document names its ministry. Each function answers only a holder of the link's secret.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY public_page_ministry ON public.workspaces FOR SELECT TO %I
    USING (current_setting('app.public_page', true) = 'on' AND tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$p$, current_user);
END $$;--> statement-breakpoint
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY public_page_doc ON public.docs FOR SELECT TO %I
    USING (current_setting('app.public_page', true) = 'on' AND public_enabled AND public_token_hash = nullif(current_setting('app.docs_public_hash', true), ''))$p$, current_user);
END $$;--> statement-breakpoint
CREATE FUNCTION public.workspace_invitation_preview(p_hash text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); actor_email text; inv public.workspace_invitations; inviter text; inviter_role text; inviter_flag boolean; ministry text; result jsonb;
  previous_token text := coalesce(current_setting('app.access_token', true), ''); previous_access text := coalesce(current_setting('app.access_tenant', true), ''); previous_tenant text := coalesce(current_setting('app.tenant_id', true), '');
BEGIN
  IF actor IS NULL OR p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' THEN RETURN '{"state":"closed"}'::jsonb; END IF;
  SELECT lower(btrim(u.email)) INTO actor_email FROM public.users u WHERE u.id = actor;
  PERFORM set_config('app.access_token', p_hash, true);
  SELECT * INTO inv FROM public.workspace_invitations WHERE token_hash = p_hash;
  IF NOT FOUND THEN PERFORM set_config('app.access_token', previous_token, true); RETURN '{"state":"closed"}'::jsonb; END IF;
  PERFORM set_config('app.access_tenant', inv.tenant_id::text, true);
  -- A link that no longer works (used, withdrawn, declined, expired or unknown) gets one neutral answer and names no ministry.
  IF inv.status <> 'pending' OR inv.expires_at <= clock_timestamp() THEN result := '{"state":"closed"}'::jsonb;
  ELSIF inv.email IS DISTINCT FROM actor_email THEN
    result := jsonb_build_object('state', 'other', 'email', inv.email);
  ELSE
    SELECT role_id, can_manage_admins INTO inviter_role, inviter_flag FROM public.workspace_members WHERE tenant_id = inv.tenant_id AND user_id = inv.created_by;
    PERFORM set_config('app.public_page', 'on', true);
    PERFORM set_config('app.tenant_id', inv.tenant_id::text, true);
    SELECT w.name INTO ministry FROM public.workspaces w WHERE w.tenant_id = inv.tenant_id;
    PERFORM set_config('app.tenant_id', previous_tenant, true);
    PERFORM set_config('app.public_page', '', true);
    SELECT u.name INTO inviter FROM public.users u WHERE u.id = inv.created_by;
    IF ministry IS NULL OR inviter_role IS NULL OR inviter_role NOT IN ('owner', 'admin') OR (inv.role = 'admin' AND NOT (inviter_role = 'owner' OR coalesce(inviter_flag, false))) THEN
      result := '{"state":"closed"}'::jsonb;
    ELSE
      result := jsonb_build_object('state', 'ready', 'ministry', ministry, 'inviter', coalesce(inviter, ''), 'role', inv.role, 'grants', inv.grants, 'email', inv.email, 'expiresAt', inv.expires_at);
    END IF;
  END IF;
  PERFORM set_config('app.access_token', previous_token, true);
  PERFORM set_config('app.access_tenant', previous_access, true);
  RETURN result;
END $$;--> statement-breakpoint
ALTER TABLE public.workspace_invitations DROP CONSTRAINT workspace_invitation_status, ADD CONSTRAINT workspace_invitation_status
  CHECK (status IN ('pending','accepted','revoked','declined') AND ((status = 'pending') = (responded_at IS NULL)) AND ((status = 'accepted') = (accepted_by IS NOT NULL)));--> statement-breakpoint
-- The audit trail takes the new action beside the other invitation ones.
ALTER POLICY access_definer_audit ON public.audit_logs WITH CHECK (
  current_user <> 'harvest_app' AND tenant_id = nullif(current_setting('app.access_tenant', true), '')::uuid
  AND action IN ('member.access_change', 'invitation.create', 'invitation.accept', 'invitation.revoke', 'invitation.reissue', 'member.remove', 'member.leave', 'invitation.decline')
);--> statement-breakpoint
-- Declining: the invited account says no to its own waiting invitation. It is its own state (the team sees "Said no"), and saying it twice is fine.
CREATE FUNCTION public.workspace_invitation_decline(p_hash text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); actor_email text; inv public.workspace_invitations; result jsonb := '{"outcome":"not_found"}';
  previous_token text := coalesce(current_setting('app.access_token', true), ''); previous_access text := coalesce(current_setting('app.access_tenant', true), '');
BEGIN
  IF actor IS NULL OR p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' THEN RETURN result; END IF;
  SELECT lower(btrim(u.email)) INTO actor_email FROM public.users u WHERE u.id = actor;
  PERFORM set_config('app.access_token', p_hash, true);
  SELECT * INTO inv FROM public.workspace_invitations WHERE token_hash = p_hash FOR UPDATE;
  IF FOUND THEN
    PERFORM set_config('app.access_tenant', inv.tenant_id::text, true);
    IF inv.email = actor_email AND inv.status = 'declined' THEN result := '{"outcome":"ok"}';
    ELSIF inv.email = actor_email AND inv.status = 'pending' AND inv.expires_at > clock_timestamp() THEN
      UPDATE public.workspace_invitations SET status = 'declined', responded_at = clock_timestamp() WHERE tenant_id = inv.tenant_id AND id = inv.id;
      INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id) VALUES (inv.tenant_id, actor, 'invitation.decline', inv.id::text);
      result := '{"outcome":"ok"}';
    END IF;
  END IF;
  PERFORM set_config('app.access_token', previous_token, true);
  PERFORM set_config('app.access_tenant', previous_access, true);
  RETURN result;
END $$;--> statement-breakpoint
-- The ministry of a publicly shared document, for the holder of its link.
CREATE FUNCTION public.docs_public_ministry(p_hash text) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous_tenant text := coalesce(current_setting('app.tenant_id', true), ''); previous_hash text := coalesce(current_setting('app.docs_public_hash', true), ''); target uuid; ministry text;
BEGIN
  IF p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
  PERFORM set_config('app.docs_public_hash', p_hash, true);
  PERFORM set_config('app.public_page', 'on', true);
  SELECT d.tenant_id INTO target FROM public.docs d WHERE d.public_enabled AND d.public_token_hash = p_hash AND d.deleted_at IS NULL;
  IF target IS NOT NULL THEN
    PERFORM set_config('app.tenant_id', target::text, true);
    SELECT w.name INTO ministry FROM public.workspaces w WHERE w.tenant_id = target;
    PERFORM set_config('app.tenant_id', previous_tenant, true);
  END IF;
  PERFORM set_config('app.public_page', '', true);
  PERFORM set_config('app.docs_public_hash', previous_hash, true);
  RETURN ministry;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.workspace_invitation_preview(text), public.workspace_invitation_decline(text), public.docs_public_ministry(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.workspace_invitation_preview(text), public.workspace_invitation_decline(text), public.docs_public_ministry(text) TO harvest_app;
--> statement-breakpoint
-- The two flags of the public pages are cleared by every scope reset, like the other definer flags.
DO $$ DECLARE fn text; def text; anchor constant text := quote_literal('app.access_target') || ',';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, anchor, '')) <> length(anchor) OR position('app.public_page' IN def) > 0 THEN
      RAISE EXCEPTION 'public pages: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, anchor, anchor || quote_literal('app.public_page') || ',' || quote_literal('app.docs_public_hash') || ',');
  END LOOP;
END $$;
