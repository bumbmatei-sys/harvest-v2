-- Keep the application role's invitation reads limited to metadata. The hash is
-- usable only by the acceptance definer and is never part of an API response.
REVOKE SELECT ON public.workspace_invitations FROM harvest_app;
GRANT SELECT (tenant_id, id, email, role, grants, can_manage_admins, created_by, status, created_at, expires_at, responded_at, accepted_by)
  ON public.workspace_invitations TO harvest_app;
--> statement-breakpoint
ALTER POLICY access_definer_audit ON public.audit_logs WITH CHECK (
  current_user <> 'harvest_app' AND tenant_id = nullif(current_setting('app.access_tenant', true), '')::uuid
  AND action IN ('member.access_change', 'invitation.create', 'invitation.accept', 'invitation.revoke', 'invitation.reissue')
);
--> statement-breakpoint
CREATE FUNCTION public.workspace_invitation_reissue(p_id uuid, p_token_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor text := nullif(current_setting('app.user_id', true), '');
  tenant uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
  previous_tenant text := coalesce(current_setting('app.access_tenant', true), '');
  actor_role text;
  manage_admins boolean;
  rotated boolean := false;
BEGIN
  IF actor IS NULL OR tenant IS NULL OR p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$' THEN
    RETURN '{"outcome":"not_found"}'::jsonb;
  END IF;

  PERFORM set_config('app.access_tenant', tenant::text, true);
  SELECT public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id), m.can_manage_admins
    INTO actor_role, manage_admins
    FROM public.workspace_members m WHERE m.tenant_id = tenant AND m.user_id = actor FOR SHARE;

  IF actor_role IN ('owner', 'admin') THEN
    UPDATE public.workspace_invitations i SET token_hash = p_token_hash
      WHERE i.tenant_id = tenant AND i.id = p_id AND i.status = 'pending' AND i.expires_at > clock_timestamp()
        AND (i.role <> 'admin' OR actor_role = 'owner' OR manage_admins);
    rotated := FOUND;
    IF rotated THEN
      INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata)
        VALUES (tenant, actor, 'invitation.reissue', p_id::text, '{}'::jsonb);
    END IF;
  END IF;
  PERFORM set_config('app.access_tenant', previous_tenant, true);

  RETURN jsonb_build_object('outcome', CASE WHEN rotated THEN 'ok' ELSE 'not_found' END);
END $$;
REVOKE ALL ON FUNCTION public.workspace_invitation_reissue(uuid, text) FROM PUBLIC, harvest_app;
GRANT EXECUTE ON FUNCTION public.workspace_invitation_reissue(uuid, text) TO harvest_app;
--> statement-breakpoint
-- The server hashes the credential before invoking SQL. Keep p_token as the
-- existing parameter name for CREATE OR REPLACE. The value is now a digest.
CREATE OR REPLACE FUNCTION public.workspace_invitation_accept(p_token text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); actor_email text; hash constant text := p_token; inv public.workspace_invitations; inviter_role text; inviter_flag boolean; prev_role text; areas text;
  k text; v text; joined boolean := false; result jsonb;
  previous_token text := coalesce(current_setting('app.access_token', true), ''); previous_tenant text := coalesce(current_setting('app.access_tenant', true), ''); previous_app_tenant text := coalesce(current_setting('app.tenant_id', true), '');
BEGIN
  IF actor IS NULL OR hash IS NULL OR hash !~ '^[a-f0-9]{64}$' THEN RETURN '{"outcome":"not_found"}'::jsonb; END IF;
  SELECT lower(btrim(u.email)) INTO actor_email FROM public.users u WHERE u.id = actor;
  PERFORM set_config('app.access_token', hash, true);
  SELECT * INTO inv FROM public.workspace_invitations WHERE token_hash = hash FOR UPDATE;
  IF NOT FOUND THEN PERFORM set_config('app.access_token', previous_token, true); RETURN '{"outcome":"not_found"}'::jsonb; END IF;
  PERFORM set_config('app.access_tenant', inv.tenant_id::text, true);
  IF inv.email IS DISTINCT FROM actor_email THEN result := '{"outcome":"not_found"}'::jsonb;
  ELSIF inv.status = 'accepted' THEN result := '{"outcome":"not_found"}'::jsonb;
  ELSIF inv.status <> 'pending' THEN result := '{"outcome":"closed"}'::jsonb;
  ELSIF inv.expires_at <= clock_timestamp() THEN result := '{"outcome":"expired"}'::jsonb;
  ELSE
    SELECT role_id, can_manage_admins INTO inviter_role, inviter_flag FROM public.workspace_members WHERE tenant_id = inv.tenant_id AND user_id = inv.created_by FOR SHARE;
    SELECT role_id INTO prev_role FROM public.workspace_members WHERE tenant_id = inv.tenant_id AND user_id = actor FOR UPDATE;
    IF inviter_role IS NULL OR inviter_role NOT IN ('owner', 'admin') OR ((inv.role = 'admin' OR prev_role = 'admin') AND NOT (inviter_role = 'owner' OR coalesce(inviter_flag, false)))
      OR prev_role = 'owner' THEN
      result := '{"outcome":"closed"}'::jsonb;
    ELSE
      areas := public.access_grants_text(inv.role, inv.grants);
      IF prev_role IS NULL THEN joined := true; INSERT INTO public.workspace_members (tenant_id, user_id, role_id, can_manage_admins) VALUES (inv.tenant_id, actor, inv.role, inv.can_manage_admins AND inv.role = 'admin'); END IF;
      DELETE FROM public.workspace_member_access WHERE tenant_id = inv.tenant_id AND user_id = actor;
      IF inv.role = 'collaborator' THEN
        FOR k, v IN SELECT key, value FROM jsonb_each_text(inv.grants) LOOP
          INSERT INTO public.workspace_member_access (tenant_id, user_id, area, level, granted_by) VALUES (inv.tenant_id, actor, k, v, inv.created_by);
        END LOOP;
      END IF;
      -- The tenant is set for the role-change trigger (follow-up revocation reads the new areas through access_role).
      IF prev_role IS NOT NULL THEN
        PERFORM set_config('app.tenant_id', inv.tenant_id::text, true);
        UPDATE public.workspace_members SET role_id = inv.role, can_manage_admins = (inv.can_manage_admins AND inv.role = 'admin') WHERE tenant_id = inv.tenant_id AND user_id = actor;
        PERFORM set_config('app.tenant_id', previous_app_tenant, true);
      END IF;
      UPDATE public.workspace_invitations SET status = 'accepted', responded_at = clock_timestamp(), accepted_by = actor WHERE tenant_id = inv.tenant_id AND id = inv.id;
      INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata)
        VALUES (inv.tenant_id, actor, 'invitation.accept', inv.id::text, jsonb_build_object('role', inv.role, 'areas', coalesce(areas, ''), 'joined', joined::text));
      result := jsonb_build_object('outcome', 'ok', 'tenantId', inv.tenant_id, 'role', inv.role, 'joined', joined);
    END IF;
  END IF;
  PERFORM set_config('app.access_token', previous_token, true);
  PERFORM set_config('app.access_tenant', previous_tenant, true);
  RETURN result;
END $$;
