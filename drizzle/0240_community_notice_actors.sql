-- Called only in the notification definer, after it establishes viewer and community scope.
CREATE FUNCTION public.community_notice_actor(
  p_tenant uuid, p_community uuid, p_viewer text, p_role text, p_forum_access boolean, p_actor text
) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  -- Use the same profile visibility and effective membership checks as community_member_profile_read.
  -- Community member profiles show initials. The account image is outside that projection.
  SELECT coalesce((
    SELECT jsonb_build_object(
      'actorUserId', m.user_id,
      'actorName', coalesce(p.display_name, u.name),
      'actorPhotoUrl', NULL,
      'actorUnavailable', false)
    FROM public.community_memberships m
    JOIN public.users u ON u.id = m.user_id
    LEFT JOIN public.community_member_profiles p
      ON (p.tenant_id, p.community_id, p.user_id) = (m.tenant_id, m.community_id, m.user_id)
    WHERE p_forum_access AND m.tenant_id = p_tenant AND m.community_id = p_community AND m.user_id = p_actor
      AND public.community_user_can_read(m.tenant_id, m.community_id, m.user_id)
      AND (p.visibility IS DISTINCT FROM 'private' OR m.user_id = p_viewer OR p_role IN ('owner', 'admin'))
      -- Apply only the viewer's blocks. The reverse direction would disclose somebody else's block.
      AND NOT EXISTS (
        SELECT 1 FROM public.community_dm_blocks b
        WHERE b.tenant_id = m.tenant_id AND b.community_id = m.community_id
          AND b.blocker_id = p_viewer AND b.blocked_id = m.user_id)
  ), jsonb_build_object('actorUserId', NULL, 'actorName', NULL, 'actorPhotoUrl', NULL, 'actorUnavailable', p_actor IS NOT NULL))
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_notice_actor(uuid,uuid,text,text,boolean,text) FROM PUBLIC, harvest_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.community_notifications_list(p_slug text, p_limit integer, p_include_dm boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); ctx record; m record; v_since timestamptz; v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 50);
  forum_access boolean;
  v_announce boolean; v_items jsonb; v_unread integer;
BEGIN
  SELECT * INTO ctx FROM public.community_forum_actor(p_slug);
  forum_access:=ctx.o_tenant IS NOT NULL;
  IF NOT forum_access THEN
    SELECT tenant AS o_tenant,community AS o_community,role AS o_role INTO ctx FROM public.community_chat_actor(p_slug);
    IF NOT p_include_dm OR ctx.o_tenant IS NULL OR NOT coalesce(public.community_chat_can(ctx.o_role,'chat:manage_channels'),false) THEN
      RETURN public.community_forum_done('not_found');
    END IF;
  END IF;
  SELECT * INTO m FROM public.community_memberships WHERE tenant_id = ctx.o_tenant AND community_id = ctx.o_community AND user_id = actor;
  v_since := public.notification_announcement_since(ctx.o_tenant, coalesce(m.notifications_seen_at, m.joined_at, m.created_at));
  v_announce := m.notify_announcements AND NOT m.notifications_muted;
  WITH n AS (
    SELECT jsonb_build_object('id', x.id, 'kind', x.kind, 'targetType', x.target_type, 'postId', x.post_id, 'count', x.actor_count,
        'detail', x.detail, 'read', x.read_at IS NOT NULL, 'createdAt', x.updated_at)
      || public.community_notice_actor(ctx.o_tenant, ctx.o_community, actor, ctx.o_role, forum_access, x.actor_id) AS j, x.updated_at AS at
      FROM public.community_notifications x
      WHERE x.in_app AND x.tenant_id = ctx.o_tenant AND x.community_id = ctx.o_community AND x.recipient_id = actor AND (forum_access OR x.kind IN ('dm','host_queue')) AND (CASE WHEN x.kind IN ('chat_mention','chat_reply') THEN (public.community_chat_user_can_read(x.tenant_id,x.community_id,x.target_id::uuid,actor) AND NOT EXISTS(SELECT 1 FROM public.community_channel_reads cr WHERE cr.channel_id=x.target_id::uuid AND cr.user_id=actor AND cr.mute='all')) WHEN x.kind = 'dm' THEN p_include_dm AND x.target_type = 'dm_conversation' AND public.community_dm_notice_allowed(x.tenant_id,x.community_id,x.target_id,x.actor_id) ELSE true END)
      ORDER BY x.updated_at DESC, x.id LIMIT v_limit),
  a AS (
    SELECT jsonb_build_object('id', 'announcement-' || p.id::text, 'kind', 'announcement', 'targetType', 'post', 'postId', p.id, 'count', 1,
        'detail', '{}'::jsonb, 'read', false, 'createdAt', p.created_at)
      || public.community_notice_actor(ctx.o_tenant, ctx.o_community, actor, ctx.o_role, forum_access, p.author_id) AS j, p.created_at AS at
      FROM public.community_posts p JOIN public.community_categories c
        ON (c.tenant_id, c.community_id, c.id) = (p.tenant_id, p.community_id, p.category_id)
      WHERE v_announce AND p.tenant_id = ctx.o_tenant AND p.community_id = ctx.o_community AND p.removed_at IS NULL AND p.held_at IS NULL
        AND (c.hosts_only OR p.pinned) AND p.created_at > v_since AND NOT public.community_harvest_hidden(p.id) AND p.author_id IS DISTINCT FROM actor
      ORDER BY p.created_at DESC, p.id LIMIT 20)
  SELECT (SELECT coalesce(jsonb_agg(s.j ORDER BY s.at DESC), '[]'::jsonb) FROM (SELECT * FROM n UNION ALL SELECT * FROM a) s),
    (SELECT count(*)::int FROM a) + (SELECT count(*)::int FROM public.community_notifications y WHERE y.in_app AND y.tenant_id = ctx.o_tenant AND y.community_id = ctx.o_community
      AND y.recipient_id = actor AND y.read_at IS NULL AND (forum_access OR y.kind IN ('dm','host_queue'))
      AND (y.kind <> 'dm' OR (p_include_dm AND y.target_type = 'dm_conversation' AND public.community_dm_notice_allowed(y.tenant_id,y.community_id,y.target_id,y.actor_id))))
    INTO v_items, v_unread;
  PERFORM public.community_definer_reset();
  RETURN jsonb_build_object('outcome', 'ok', 'items', v_items, 'unread', v_unread);
END $$;
