-- Phones show the last message of each private conversation in the Messages list (founder mockup, 18 Dec 2026). The list function keeps its output and
-- adds one key, `preview`: the newest message of the conversation that is not deleted, cut to 120 characters with its white space collapsed. The list
-- already reads only conversations the caller takes part in (community_dm_visible), so nobody else receives a preview.
CREATE OR REPLACE FUNCTION public.community_dm_list(p_slug text, p_before_at timestamptz DEFAULT NULL, p_before_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor text := nullif(current_setting('app.user_id', true), '');
  ctx record;
  items jsonb;
  policy text;
  accepts boolean;
  blocks jsonb;
  next_page jsonb;
BEGIN
  SELECT * INTO ctx FROM public.community_chat_actor(p_slug);
  IF ctx.tenant IS NULL OR public.community_dm_active(ctx.tenant, ctx.community, actor) IS NULL THEN
    RETURN public.community_chat_done('{"outcome":"not_found"}');
  END IF;
  SELECT dm_policy INTO policy FROM public.communities WHERE tenant_id = ctx.tenant AND id = ctx.community;
  SELECT dm_accept_members INTO accepts FROM public.community_memberships WHERE community_id = ctx.community AND user_id = actor;
  WITH page AS MATERIALIZED (
    SELECT * FROM public.community_dm_visible(ctx.tenant,ctx.community,actor) v
    WHERE p_before_id IS NULL OR coalesce(v.last_message_at,'-infinity'::timestamptz) < coalesce(p_before_at,'-infinity'::timestamptz)
      OR (v.last_message_at IS NOT DISTINCT FROM p_before_at AND v.id > p_before_id)
    ORDER BY last_message_at DESC NULLS LAST,id LIMIT 101
  ), bounded AS (SELECT * FROM page ORDER BY last_message_at DESC NULLS LAST,id LIMIT 100)
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'latestRev', v.last_rev::text, 'lastMessageAt', v.last_message_at,
    'otherId', v.other_id, 'otherName', v.other_name, 'muted', v.muted, 'canSend', v.can_send,
    'unread', CASE WHEN v.muted THEN 0 ELSE (SELECT count(*) FROM (SELECT 1 FROM public.community_dm_messages m
      WHERE m.conversation_id = v.id AND m.seq > v.last_read_seq AND m.author_id IS DISTINCT FROM actor
        AND m.deleted_at IS NULL LIMIT 100) bounded) END,
    'preview', (SELECT left(btrim(regexp_replace(m.body, '\s+', ' ', 'g')), 120) FROM public.community_dm_messages m
      WHERE m.conversation_id = v.id AND m.deleted_at IS NULL ORDER BY m.seq DESC LIMIT 1)) ORDER BY v.last_message_at DESC NULLS LAST, v.id), '[]')
    , CASE WHEN (SELECT count(*) FROM page)>100 THEN
      (SELECT jsonb_build_object('at', n.last_message_at, 'id', n.id) FROM bounded n
        ORDER BY n.last_message_at ASC NULLS FIRST,n.id DESC LIMIT 1) END
    INTO items, next_page FROM bounded v;
  SELECT coalesce(jsonb_agg(blocked_id ORDER BY blocked_id), '[]') INTO blocks FROM public.community_dm_blocks
    WHERE tenant_id = ctx.tenant AND community_id = ctx.community AND blocker_id = actor;
  RETURN public.community_chat_done(jsonb_build_object('outcome','ok','items',items,'policy',policy,
    'next',next_page,'acceptMembers',coalesce(accepts,true),'blockedUserIds',blocks));
END $$;
