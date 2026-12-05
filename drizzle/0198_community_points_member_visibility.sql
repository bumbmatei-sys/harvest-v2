-- Every existing hidden row was created by a host. Retain that hide and track
-- the member's own choice independently so a moderator cannot undo it.
ALTER TABLE public.community_points_hidden_members
  ADD COLUMN hidden_by_host boolean DEFAULT true NOT NULL,
  ADD COLUMN hidden_by_self boolean DEFAULT false NOT NULL,
  ADD CONSTRAINT point_hidden_member_source CHECK (hidden_by_host OR hidden_by_self);
--> statement-breakpoint
-- Internal to the points definer. Its caller authorizes the action and resolves the active target.
CREATE FUNCTION public.community_points_set_visibility(
  p_tenant uuid, p_community uuid, p_user text, p_host boolean, p_hidden boolean
) RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('community_points_visibility:' || p_tenant::text || ':' || p_community::text || ':' || p_user, 0));

  IF p_hidden THEN
    INSERT INTO public.community_points_hidden_members AS h
      (tenant_id, community_id, user_id, hidden_by_host, hidden_by_self)
    VALUES (p_tenant, p_community, p_user, p_host, NOT p_host)
    ON CONFLICT (tenant_id, community_id, user_id) DO UPDATE
      SET hidden_by_host = h.hidden_by_host OR excluded.hidden_by_host,
          hidden_by_self = h.hidden_by_self OR excluded.hidden_by_self;
  ELSIF p_host THEN
    DELETE FROM public.community_points_hidden_members h
      WHERE (h.tenant_id, h.community_id, h.user_id) = (p_tenant, p_community, p_user) AND NOT h.hidden_by_self;
    UPDATE public.community_points_hidden_members h SET hidden_by_host = false
      WHERE (h.tenant_id, h.community_id, h.user_id) = (p_tenant, p_community, p_user) AND h.hidden_by_host;
  ELSE
    IF EXISTS (SELECT 1 FROM public.community_points_hidden_members h
      WHERE (h.tenant_id, h.community_id, h.user_id) = (p_tenant, p_community, p_user) AND h.hidden_by_host) THEN
      RETURN '{"outcome":"host_hidden"}';
    END IF;
    DELETE FROM public.community_points_hidden_members h
      WHERE (h.tenant_id, h.community_id, h.user_id) = (p_tenant, p_community, p_user);
  END IF;
  RETURN '{"outcome":"ok"}';
END $$;
REVOKE ALL ON FUNCTION public.community_points_set_visibility(uuid, uuid, text, boolean, boolean) FROM PUBLIC, harvest_app;
--> statement-breakpoint
-- Keep the deployed points logic, including the takedown check and scoring.
DO $$
DECLARE
  patch record;
  definition text := pg_get_functiondef('public.community_points_scoped(uuid,uuid,text,text,jsonb)'::regprocedure);
  updated text;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ($old$  target_user text;$old$, $new$  target_user text;
  hidden_by text;$new$),
    ($old$p_action NOT IN ('settings', 'read')$old$, $new$p_action NOT IN ('settings', 'read', 'set_my_leaderboard_visibility')$new$),
    ($old$  ELSIF p_action IN ('attendance', 'hide') THEN
    target_user := p_input->>'userId';$old$,
     $new$  ELSIF p_action IN ('attendance', 'hide', 'set_my_leaderboard_visibility') THEN
    target_user := CASE WHEN p_action = 'set_my_leaderboard_visibility' THEN p_actor ELSE p_input->>'userId' END;$new$),
    ($old$    IF p_action = 'hide' THEN
      IF (p_input->>'hidden')::boolean THEN
        INSERT INTO public.community_points_hidden_members VALUES (p_tenant, p_community, target_user) ON CONFLICT DO NOTHING;
      ELSE
        DELETE FROM public.community_points_hidden_members h WHERE h.tenant_id = p_tenant AND h.community_id = p_community AND h.user_id = target_user;
      END IF;
    ELSE$old$,
     $new$    IF p_action <> 'attendance' THEN
      IF jsonb_typeof(p_input->'hidden') IS DISTINCT FROM 'boolean' THEN RETURN '{"outcome":"invalid"}'; END IF;
      RETURN public.community_points_set_visibility(p_tenant, p_community, target_user, p_action = 'hide', (p_input->>'hidden')::boolean);
    ELSE$new$),
    ($old$  IF NOT prefs.enabled THEN
    RETURN jsonb_build_object('outcome','ok', 'settings',$old$,
     $new$  SELECT CASE WHEN h.hidden_by_host THEN 'host' ELSE 'self' END INTO hidden_by
    FROM public.community_points_hidden_members h
    WHERE (h.tenant_id, h.community_id, h.user_id) = (p_tenant, p_community, p_actor);
  IF NOT prefs.enabled THEN
    RETURN jsonb_build_object('outcome','ok',
      'leaderboardVisibility', jsonb_build_object('hidden', hidden_by IS NOT NULL, 'hiddenBy', hidden_by),
      'settings',$new$),
    ($old$    'settings', jsonb_build_object('enabled',true$old$,
     $new$    'leaderboardVisibility', jsonb_build_object('hidden', hidden_by IS NOT NULL, 'hiddenBy', hidden_by),
    'settings', jsonb_build_object('enabled',true$new$)
  ) AS replacements(before_text, after_text)
  LOOP
    updated := replace(definition, patch.before_text, patch.after_text);
    IF length(updated) - length(definition) <> length(patch.after_text) - length(patch.before_text) THEN
      RAISE EXCEPTION 'Unexpected community_points_scoped definition';
    END IF;
    definition := updated;
  END LOOP;
  EXECUTE definition;
END $$;
