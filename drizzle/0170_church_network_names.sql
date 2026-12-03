-- Founder decision (1 Dec 2026): a ministry asked to link sees the requesting ministry's public name.
-- Names come only from a published ministry profile whose name field is public. A ministry without one
-- can't send a link request, and a request whose sender no longer has one can't be accepted.
DO $$
DECLARE item record; original text; patched text; anchor text := '''app.community_stats_write''';
  replacement text := anchor || ',''app.church_network_names''';
BEGIN
  FOR item IN SELECT unnest(ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()']) AS signature LOOP
    original := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(original, anchor, replacement);
    IF pg_catalog.length(patched) - pg_catalog.length(original) <> pg_catalog.length(replacement) - pg_catalog.length(anchor) THEN
      RAISE EXCEPTION 'Expected one reset insertion point in %', item.signature;
    END IF;
    EXECUTE patched;
  END LOOP;
  EXECUTE format($p$CREATE POLICY church_network_names ON public.ministry_profiles FOR SELECT TO %I
    USING (current_setting('app.church_network_names', true) = 'on' AND published)$p$, current_user);
  EXECUTE format($p$CREATE POLICY church_network_names ON public.ministry_profile_fields FOR SELECT TO %I
    USING (current_setting('app.church_network_names', true) = 'on' AND field = 'name' AND visibility = 'public')$p$, current_user);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.church_network_public_name(p_tenant uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT nullif(trim(n.value #>> '{}'), '')
  FROM public.ministry_profiles p
  JOIN public.ministry_profile_fields n ON n.tenant_id = p.tenant_id AND n.field = 'name' AND n.visibility = 'public'
  WHERE p.tenant_id = p_tenant AND p.published
    AND current_setting('app.church_network_names', true) = 'on'
$$;
REVOKE ALL ON FUNCTION public.church_network_public_name(uuid) FROM PUBLIC, harvest_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.church_network(p_tenant uuid, p_action text, p_target uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
DECLARE link public.church_network_links%ROWTYPE;
DECLARE answer jsonb;
DECLARE outreach_count bigint;
DECLARE refused text;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF actor IS NULL OR p_tenant IS NULL OR p_target IS NULL OR p_action IS NULL
    OR p_action NOT IN ('request','accept','unlink','count')
    OR (p_action = 'request' AND p_tenant = p_target) THEN RETURN NULL; END IF;

  PERFORM set_config('app.access_tenant', p_tenant::text, true);
  PERFORM 1 FROM public.workspace_members m
    WHERE m.tenant_id = p_tenant AND m.user_id = actor AND public.access_role(p_tenant, actor, 'settings', m.role_id) = 'owner' FOR SHARE;
  IF FOUND THEN
    IF p_action = 'request' THEN
      PERFORM set_config('app.church_network_names', 'on', true);
      IF public.church_network_public_name(p_tenant) IS NULL THEN refused := 'public_name_required'; END IF;
      PERFORM set_config('app.church_network_names', '', true);
      IF refused IS NULL THEN
        BEGIN
          INSERT INTO public.church_network_links (parent_id, child_id, requested_by)
            VALUES (p_tenant, p_target, actor)
          ON CONFLICT (parent_id, child_id) WHERE unlinked_at IS NULL DO NOTHING RETURNING * INTO link;
          IF NOT FOUND THEN
            SELECT * INTO link FROM public.church_network_links
            WHERE parent_id = p_tenant AND child_id = p_target AND unlinked_at IS NULL;
          END IF;
        EXCEPTION WHEN foreign_key_violation THEN
          link := NULL;
        END;
      END IF;
    ELSIF p_action = 'accept' THEN
      SELECT * INTO link FROM public.church_network_links
        WHERE id = p_target AND child_id = p_tenant AND accepted_at IS NULL AND unlinked_at IS NULL FOR UPDATE;
      IF FOUND THEN
        PERFORM set_config('app.church_network_names', 'on', true);
        IF public.church_network_public_name(link.parent_id) IS NULL THEN refused := 'requester_name_missing'; END IF;
        PERFORM set_config('app.church_network_names', '', true);
        link := NULL;
      END IF;
      IF refused IS NULL THEN
        UPDATE public.church_network_links SET accepted_at = now(), accepted_by = actor
          WHERE id = p_target AND child_id = p_tenant AND accepted_at IS NULL AND unlinked_at IS NULL
          RETURNING * INTO link;
        IF NOT FOUND THEN
          SELECT * INTO link FROM public.church_network_links
          WHERE id = p_target AND child_id = p_tenant AND accepted_at IS NOT NULL AND unlinked_at IS NULL;
        END IF;
      END IF;
    ELSIF p_action = 'unlink' THEN
      UPDATE public.church_network_links SET unlinked_at = now(), unlinked_by = actor
        WHERE id = p_target AND p_tenant IN (parent_id, child_id) AND unlinked_at IS NULL
        RETURNING * INTO link;
      IF NOT FOUND THEN
        SELECT * INTO link FROM public.church_network_links
        WHERE id = p_target AND p_tenant IN (parent_id, child_id) AND unlinked_at IS NOT NULL;
      END IF;
    ELSE
      SELECT * INTO link FROM public.church_network_links
        WHERE id = p_target AND parent_id = p_tenant AND accepted_at IS NOT NULL AND unlinked_at IS NULL FOR SHARE;
      IF FOUND THEN
        PERFORM set_config('app.church_network_child', link.child_id::text, true);
        SELECT count(*) INTO outreach_count FROM public.campaigns
          WHERE tenant_id = link.child_id AND status = 'active' AND archived_at IS NULL AND type = 'local_outreach';
        PERFORM set_config('app.church_network_child', '', true);
      END IF;
    END IF;
  END IF;
  PERFORM set_config('app.access_tenant', '', true);
  IF refused IS NOT NULL THEN RETURN jsonb_build_object('refused', refused); END IF;
  IF link.id IS NULL THEN RETURN NULL; END IF;
  answer := jsonb_build_object('id', link.id, 'parentId', link.parent_id, 'childId', link.child_id,
    'status', CASE WHEN link.unlinked_at IS NOT NULL THEN 'unlinked'
                   WHEN link.accepted_at IS NOT NULL THEN 'linked' ELSE 'pending' END);
  IF p_action = 'count' THEN
    answer := answer || jsonb_build_object('activeOutreachCampaigns', outreach_count);
  END IF;
  RETURN answer;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.church_network_invitations(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
DECLARE answer jsonb;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF actor IS NULL OR p_tenant IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.access_tenant', p_tenant::text, true);
  IF EXISTS (SELECT 1 FROM public.workspace_members WHERE tenant_id = p_tenant AND user_id = actor AND public.access_role(p_tenant, actor, 'settings', role_id) = 'owner') THEN
    PERFORM set_config('app.church_network_names', 'on', true);
    -- counterpartName is the other ministry's public name, or null when it has none published.
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'parentId', l.parent_id, 'childId', l.child_id,
      'status', CASE WHEN l.accepted_at IS NULL THEN 'pending' ELSE 'linked' END,
      'counterpartName', public.church_network_public_name(CASE WHEN l.parent_id = p_tenant THEN l.child_id ELSE l.parent_id END))
      ORDER BY l.requested_at DESC, l.id), '[]')
    INTO answer FROM (SELECT id, parent_id, child_id, accepted_at, requested_at FROM public.church_network_links
      WHERE p_tenant IN (parent_id, child_id) AND unlinked_at IS NULL ORDER BY requested_at DESC, id LIMIT 100) l;
    PERFORM set_config('app.church_network_names', '', true);
  END IF;
  PERFORM set_config('app.access_tenant', '', true);
  RETURN answer;
END $$;
