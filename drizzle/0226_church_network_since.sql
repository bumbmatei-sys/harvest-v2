CREATE OR REPLACE FUNCTION public.church_network_invitations(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
DECLARE answer jsonb;
DECLARE prior jsonb;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL THEN RETURN NULL; END IF;
  -- Clear inherited definer scope and restore the caller's settings after the read.
  prior := public.blog_scope_clear();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.access_tenant', p_tenant::text, true);
  IF EXISTS (SELECT 1 FROM public.workspace_members WHERE tenant_id = p_tenant AND user_id = actor AND public.access_role(p_tenant, actor, 'settings', role_id) = 'owner') THEN
    PERFORM set_config('app.church_network_names', 'on', true);
    -- counterpartName is the other ministry's public name, or null when it has none published.
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'parentId', l.parent_id, 'childId', l.child_id,
      'status', CASE WHEN l.accepted_at IS NULL THEN 'pending' ELSE 'linked' END,
      'requestedAt', l.requested_at, 'linkedAt', l.accepted_at,
      'counterpartName', public.church_network_public_name(CASE WHEN l.parent_id = p_tenant THEN l.child_id ELSE l.parent_id END))
      ORDER BY l.requested_at DESC, l.id), '[]')
    INTO answer FROM (SELECT id, parent_id, child_id, accepted_at, requested_at FROM public.church_network_links
      WHERE p_tenant IN (parent_id, child_id) AND unlinked_at IS NULL ORDER BY requested_at DESC, id LIMIT 100) l;
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN answer;
END $$;
