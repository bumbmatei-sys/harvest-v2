-- These functions test the stored base role (role_id) on purpose: owner and admin are never grant-derived, so public.access_role is not consulted.
-- Settings rework (Dec 2026): removing a member and leaving a ministry. Both are audited definers like workspace_access_change (0113): the application role
-- has no direct way to delete a membership. A ministry always keeps an owner (an owner is never removed here and cannot leave as the last owner), and
-- only an owner or an admin who manages admins removes an admin.
ALTER POLICY access_definer_audit ON public.audit_logs WITH CHECK (
  current_user <> 'harvest_app' AND tenant_id = nullif(current_setting('app.access_tenant', true), '')::uuid
  AND action IN ('member.access_change', 'invitation.create', 'invitation.accept', 'invitation.revoke', 'invitation.reissue', 'member.remove', 'member.leave')
);
--> statement-breakpoint
CREATE FUNCTION public.workspace_member_remove(p_user text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); t uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
  actor_role text; actor_flag boolean; target_role text;
BEGIN
  IF actor IS NULL OR t IS NULL OR p_user IS NULL OR actor = p_user THEN RETURN '{"outcome":"forbidden"}'::jsonb; END IF;
  PERFORM set_config('app.access_tenant', t::text, true);
  -- Owner rows are locked in a fixed order first, so two owners leaving (or an owner change racing a removal) serialise and each sees the other's result.
  PERFORM 1 FROM public.workspace_members WHERE tenant_id = t AND role_id = 'owner' ORDER BY user_id FOR UPDATE;
  SELECT role_id, can_manage_admins INTO actor_role, actor_flag FROM public.workspace_members WHERE tenant_id = t AND user_id = actor FOR SHARE;
  IF actor_role IS NULL OR actor_role NOT IN ('owner', 'admin') THEN PERFORM set_config('app.access_tenant', '', true); RETURN '{"outcome":"forbidden"}'::jsonb; END IF;
  SELECT role_id INTO target_role FROM public.workspace_members WHERE tenant_id = t AND user_id = p_user FOR UPDATE;
  IF target_role IS NULL THEN PERFORM set_config('app.access_tenant', '', true); RETURN '{"outcome":"not_found"}'::jsonb; END IF;
  -- An owner leaves through ownership transfer, never by being removed.
  IF target_role = 'owner' THEN PERFORM set_config('app.access_tenant', '', true); RETURN '{"outcome":"forbidden"}'::jsonb; END IF;
  IF target_role = 'admin' AND NOT (actor_role = 'owner' OR coalesce(actor_flag, false)) THEN PERFORM set_config('app.access_tenant', '', true); RETURN '{"outcome":"forbidden"}'::jsonb; END IF;
  DELETE FROM public.workspace_member_access WHERE tenant_id = t AND user_id = p_user;
  DELETE FROM public.workspace_members WHERE tenant_id = t AND user_id = p_user;
  INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata) VALUES (t, actor, 'member.remove', p_user, jsonb_build_object('role', target_role));
  PERFORM set_config('app.access_tenant', '', true);
  RETURN jsonb_build_object('outcome', 'ok', 'role', target_role);
END $$;
REVOKE ALL ON FUNCTION public.workspace_member_remove(text) FROM PUBLIC, harvest_app;
GRANT EXECUTE ON FUNCTION public.workspace_member_remove(text) TO harvest_app;
--> statement-breakpoint
CREATE FUNCTION public.workspace_member_leave() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); t uuid := nullif(current_setting('app.tenant_id', true), '')::uuid; own_role text;
BEGIN
  IF actor IS NULL OR t IS NULL THEN RETURN '{"outcome":"forbidden"}'::jsonb; END IF;
  PERFORM set_config('app.access_tenant', t::text, true);
  -- Owner rows are locked in a fixed order first, so two owners leaving (or an owner change racing a removal) serialise and each sees the other's result.
  PERFORM 1 FROM public.workspace_members WHERE tenant_id = t AND role_id = 'owner' ORDER BY user_id FOR UPDATE;
  SELECT role_id INTO own_role FROM public.workspace_members WHERE tenant_id = t AND user_id = actor FOR UPDATE;
  IF own_role IS NULL THEN PERFORM set_config('app.access_tenant', '', true); RETURN '{"outcome":"not_found"}'::jsonb; END IF;
  -- The last owner transfers ownership (or deletes the ministry) first: a ministry is never left without an owner.
  IF own_role = 'owner' AND NOT EXISTS (SELECT 1 FROM public.workspace_members WHERE tenant_id = t AND role_id = 'owner' AND user_id <> actor) THEN
    PERFORM set_config('app.access_tenant', '', true); RETURN '{"outcome":"conflict"}'::jsonb;
  END IF;
  DELETE FROM public.workspace_member_access WHERE tenant_id = t AND user_id = actor;
  DELETE FROM public.workspace_members WHERE tenant_id = t AND user_id = actor;
  INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata) VALUES (t, actor, 'member.leave', actor, jsonb_build_object('role', own_role));
  PERFORM set_config('app.access_tenant', '', true);
  RETURN jsonb_build_object('outcome', 'ok', 'role', own_role);
END $$;
REVOKE ALL ON FUNCTION public.workspace_member_leave() FROM PUBLIC, harvest_app;
GRANT EXECUTE ON FUNCTION public.workspace_member_leave() TO harvest_app;
