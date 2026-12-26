-- A big community's lists can be searched and are never cut off silently (docs/plans/lots-of-data.md, point 9). The member list takes a name and a
-- number of rows; the hosts' list puts banned people first, so someone banned is always there to unban.
CREATE FUNCTION public.community_member_roster_page(p_slug text, p_chat boolean, p_query text, p_limit integer) RETURNS SETOF jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE ctx record; wanted text := nullif(lower(btrim(coalesce(p_query, ''))), '');
BEGIN
  IF nullif(current_setting('app.user_id', true), '') IS NULL THEN RETURN; END IF;
  SELECT * INTO ctx FROM public.community_forum_actor(p_slug);
  IF ctx.o_tenant IS NOT NULL AND (NOT p_chat OR EXISTS (
    SELECT FROM public.communities WHERE tenant_id = ctx.o_tenant AND id = ctx.o_community AND chat_enabled
  )) THEN
    -- Chat sees every eligible member, but a member whose profile is private or unlisted (and is not the viewer) is
    -- reduced, when they hold a staff role, to an id and a role (no name, no joined date); other hidden members are omitted entirely. Community owners and admins keep seeing everyone. That keeps a staff badge resolvable on messages the
    -- viewer can already see without making a hidden member discoverable. The directory still omits hidden members.
    RETURN QUERY SELECT CASE WHEN p_chat AND coalesce(p.visibility, 'members') <> 'members'
        AND m.user_id <> nullif(current_setting('app.user_id', true), '') AND coalesce(ctx.o_role, '') NOT IN ('owner', 'admin')
      THEN jsonb_build_object('userId', m.user_id, 'role', m.role, 'hidden', true)
      ELSE jsonb_build_object('userId', m.user_id,
        'name', CASE WHEN p_chat THEN u.name ELSE coalesce(p.display_name, u.name) END,
        'role', m.role, 'joinedAt', m.joined_at) END
    FROM public.community_memberships m JOIN public.users u ON u.id = m.user_id
    LEFT JOIN public.community_member_profiles p
      ON (p.tenant_id, p.community_id, p.user_id) = (m.tenant_id, m.community_id, m.user_id)
    WHERE m.tenant_id = ctx.o_tenant AND m.community_id = ctx.o_community
      AND (p_chat OR coalesce(p.visibility, 'members') = 'members')
      AND NOT (p_chat AND coalesce(p.visibility, 'members') <> 'members'
        AND m.user_id <> nullif(current_setting('app.user_id', true), '') AND coalesce(ctx.o_role, '') NOT IN ('owner', 'admin')
        AND m.role NOT IN ('owner', 'admin', 'moderator'))
      AND public.community_user_can_read(m.tenant_id, m.community_id, m.user_id)
      AND (wanted IS NULL OR strpos(lower(CASE WHEN p_chat THEN u.name ELSE coalesce(p.display_name, u.name) END), wanted) > 0)
    ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'moderator' THEN 2 WHEN 'contributor' THEN 3 ELSE 4 END,
      m.joined_at NULLS LAST, m.user_id
    LIMIT greatest(1, least(coalesce(p_limit, 1000), 20000));
  END IF;
  PERFORM public.community_definer_reset();
END $$;
REVOKE ALL ON FUNCTION public.community_member_roster_page(text, boolean, text, integer) FROM PUBLIC, harvest_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.community_member_roster(p_slug text, p_chat boolean) RETURNS SETOF jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT * FROM public.community_member_roster_page(p_slug, p_chat, NULL, 1000)
$$;
--> statement-breakpoint
CREATE FUNCTION public.community_member_directory_page(p_slug text, p_query text, p_limit integer) RETURNS SETOF jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT * FROM public.community_member_roster_page(p_slug, false, p_query, p_limit)
$$;
REVOKE ALL ON FUNCTION public.community_member_directory_page(text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_member_directory_page(text, text, integer) TO harvest_app;
--> statement-breakpoint
CREATE FUNCTION public.community_moderation_members_page(p_slug text, p_query text, p_limit integer) RETURNS SETOF jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE ctx record; wanted text := nullif(lower(btrim(coalesce(p_query, ''))), '');
BEGIN
  SELECT * INTO ctx FROM public.community_forum_actor(p_slug);
  IF ctx.o_tenant IS NULL OR ctx.o_role NOT IN ('owner', 'admin', 'moderator') THEN PERFORM public.community_definer_reset(); RETURN; END IF;
  RETURN QUERY SELECT jsonb_build_object('userId', m.user_id, 'name', u.name, 'role', m.role, 'status', m.status, 'joinedAt', m.joined_at,
      'mutedUntil', CASE WHEN m.muted_until > now() THEN m.muted_until END,
      'warnings', (SELECT count(*)::int FROM public.community_warnings w WHERE w.tenant_id = m.tenant_id AND w.community_id = m.community_id AND w.user_id = m.user_id))
    FROM public.community_memberships m JOIN public.users u ON u.id = m.user_id
    WHERE m.tenant_id = ctx.o_tenant AND m.community_id = ctx.o_community AND m.status IN ('active', 'banned')
      AND (wanted IS NULL OR strpos(lower(u.name), wanted) > 0)
    ORDER BY (m.status = 'banned') DESC, CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'moderator' THEN 2 WHEN 'contributor' THEN 3 ELSE 4 END, m.joined_at NULLS LAST, m.user_id
    LIMIT greatest(1, least(coalesce(p_limit, 2000), 20000));
  PERFORM public.community_definer_reset();
END $$;
REVOKE ALL ON FUNCTION public.community_moderation_members_page(text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_moderation_members_page(text, text, integer) TO harvest_app;
