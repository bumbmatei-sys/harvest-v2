-- Placeholder number; renumbered at joining.
-- What a project invitation says before it is answered: the project, the ministry, who invites and as what, to the invited account only. Another account
-- learns the address it was sent to (masked by the server) and nothing else; used, withdrawn, expired, closed or unknown links get one neutral answer.
-- Read only: the policies of 0110 and the public page's ministry name, no new flag.
CREATE FUNCTION public.campaign_invitation_preview(p_token_hash text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); actor_email text; inv public.campaign_draft_invitations; draft public.campaign_drafts;
  ministry text; inviter text; result jsonb := '{"state":"closed"}'; mine boolean; member boolean;
  previous_token text := coalesce(current_setting('app.campaign_invite_token', true), ''); previous_invite text := coalesce(current_setting('app.campaign_invite_tenant', true), '');
  previous_tenant text := coalesce(current_setting('app.tenant_id', true), ''); previous_page text := coalesce(current_setting('app.public_page', true), '');
BEGIN
  IF actor IS NULL OR p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$' THEN RETURN result; END IF;
  SELECT lower(btrim(u.email)) INTO actor_email FROM public.users u WHERE u.id = actor;
  PERFORM set_config('app.campaign_invite_token', p_token_hash, true);
  SELECT * INTO inv FROM public.campaign_draft_invitations WHERE token_hash = p_token_hash;
  IF FOUND AND inv.status = 'pending' AND inv.expires_at > clock_timestamp() AND NOT public.ministry_closing(inv.tenant_id) THEN
    PERFORM set_config('app.campaign_invite_tenant', inv.tenant_id::text, true);
    SELECT * INTO draft FROM public.campaign_drafts d WHERE d.tenant_id = inv.tenant_id AND d.id = inv.draft_id;
    IF FOUND AND draft.status <> 'discarded' AND inv.department = ANY (draft.departments) THEN
      mine := CASE inv.kind WHEN 'member' THEN inv.user_id IS NOT DISTINCT FROM actor ELSE inv.email IS NOT DISTINCT FROM actor_email END;
      IF NOT mine THEN
        result := jsonb_build_object('state', 'other', 'email', coalesce(inv.email, (SELECT u.email FROM public.users u WHERE u.id = inv.user_id), ''));
      ELSE
        member := EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = inv.tenant_id AND m.user_id = actor
          AND public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) IN ('owner', 'admin', 'member'));
        PERFORM set_config('app.public_page', 'on', true);
        PERFORM set_config('app.tenant_id', inv.tenant_id::text, true);
        SELECT w.name INTO ministry FROM public.workspaces w WHERE w.tenant_id = inv.tenant_id;
        PERFORM set_config('app.tenant_id', previous_tenant, true);
        PERFORM set_config('app.public_page', previous_page, true);
        SELECT u.name INTO inviter FROM public.users u WHERE u.id = inv.created_by;
        IF ministry IS NOT NULL THEN
          result := jsonb_build_object('state', 'ready', 'ministry', ministry, 'inviter', coalesce(inviter, ''), 'project', coalesce(draft.name, ''),
            'department', inv.department, 'role', inv.role, 'member', member, 'email', actor_email, 'expiresAt', inv.expires_at);
        END IF;
      END IF;
    END IF;
  END IF;
  PERFORM set_config('app.campaign_invite_token', previous_token, true);
  PERFORM set_config('app.campaign_invite_tenant', previous_invite, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.campaign_invitation_preview(text) FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.campaign_invitation_preview(text) TO harvest_app;
