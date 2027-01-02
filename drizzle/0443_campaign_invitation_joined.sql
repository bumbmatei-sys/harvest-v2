-- An accepted invitation opened again answered "can't be used". The person who accepted it is now told they joined, with a way to the project; everyone
-- else, and that person once removed from the project or the ministry, still gets the one neutral answer. The rest is 0425's function unchanged.
CREATE OR REPLACE FUNCTION public.campaign_invitation_preview(p_token_hash text) RETURNS jsonb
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
  ELSIF FOUND AND inv.status = 'accepted' AND inv.accepted_by = actor AND NOT public.ministry_closing(inv.tenant_id) THEN
    -- Only the person who accepted this very invitation, while still in the ministry and on the project.
    PERFORM set_config('app.campaign_invite_tenant', inv.tenant_id::text, true);
    SELECT * INTO draft FROM public.campaign_drafts d WHERE d.tenant_id = inv.tenant_id AND d.id = inv.draft_id;
    IF FOUND AND draft.status <> 'discarded' AND inv.department = ANY (draft.departments)
      AND EXISTS (SELECT 1 FROM public.campaign_draft_assignments a WHERE a.tenant_id = inv.tenant_id AND a.draft_id = inv.draft_id AND a.user_id = actor AND a.department = inv.department)
      AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = inv.tenant_id AND m.user_id = actor) THEN
      member := EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = inv.tenant_id AND m.user_id = actor
        AND public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) IN ('owner', 'admin', 'member'));
      result := jsonb_build_object('state', 'joined', 'tenantId', inv.tenant_id, 'draftId', inv.draft_id, 'department', inv.department, 'role', inv.role, 'member', member);
    END IF;
  END IF;
  PERFORM set_config('app.campaign_invite_token', previous_token, true);
  PERFORM set_config('app.campaign_invite_tenant', previous_invite, true);
  RETURN result;
END $$;
