CREATE TABLE "community_support_threads" (
	"tenant_id" uuid NOT NULL,
	"community_id" uuid NOT NULL,
	"member_id" text NOT NULL,
	"conversation_id" uuid NOT NULL,
	"assigned_to" text,
	"closed_at" timestamp with time zone,
	CONSTRAINT "community_support_threads_tenant_id_community_id_member_id_pk" PRIMARY KEY("tenant_id","community_id","member_id")
);
--> statement-breakpoint
ALTER TABLE "community_memberships" ADD COLUMN "can_manage_support" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "community_support_threads" ADD CONSTRAINT "community_support_threads_assigned_to_users_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_support_threads" ADD CONSTRAINT "community_support_member_fk" FOREIGN KEY ("tenant_id","community_id","member_id") REFERENCES "public"."community_memberships"("tenant_id","community_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_support_threads" ADD CONSTRAINT "community_support_conversation_fk" FOREIGN KEY ("tenant_id","community_id","conversation_id") REFERENCES "public"."community_dm_conversations"("tenant_id","community_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "community_support_conversation_idx" ON "community_support_threads" USING btree ("conversation_id");
--> statement-breakpoint
ALTER TABLE public.community_support_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_support_threads FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_support_threads FROM PUBLIC, harvest_app;
DO $$ BEGIN
  EXECUTE format($policy$CREATE POLICY support_scope ON public.community_support_threads TO %I
    USING (tenant_id::text = current_setting('app.community_definer_tenant', true)
      AND community_id::text = current_setting('app.community_support_id', true))
    WITH CHECK (tenant_id::text = current_setting('app.community_definer_tenant', true)
      AND community_id::text = current_setting('app.community_support_id', true))$policy$, current_user);
  EXECUTE format($policy$CREATE POLICY support_export ON public.community_support_threads FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND nullif(current_setting('app.user_id', true),'') IN (member_id, assigned_to))$policy$, current_user);
END $$;
--> statement-breakpoint
-- Support hosts follow the staff rule of community_chat_role and community_dm_reviewers: ministry owners and admins (Communities
-- access), community owners and admins, and moderators an owner or admin granted support access.
CREATE FUNCTION public.community_support_host(p_tenant uuid, p_community uuid, p_user text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN public.community_dm_active(p_tenant, p_community, p_user) IN ('owner', 'admin') THEN true
    WHEN public.community_dm_active(p_tenant, p_community, p_user) = 'moderator' THEN EXISTS (
      SELECT FROM public.community_memberships m WHERE m.tenant_id = p_tenant AND m.community_id = p_community
        AND m.user_id = p_user AND m.status = 'active' AND m.role = 'moderator' AND m.can_manage_support)
    ELSE false END
$$;
REVOKE ALL ON FUNCTION public.community_support_host(uuid,uuid,text) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.community_support_allowed(p_tenant uuid, p_community uuid, p_conversation uuid, p_actor text)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.community_support_id', true); result boolean;
BEGIN
  PERFORM set_config('app.community_support_id', p_community::text, true);
  result := EXISTS (
    SELECT FROM public.community_support_threads s WHERE s.tenant_id = p_tenant AND s.community_id = p_community
      AND s.conversation_id = p_conversation
      AND public.community_user_can_read(p_tenant, p_community, s.member_id)
      AND (s.member_id = p_actor OR (public.community_support_host(p_tenant, p_community, p_actor)
        AND NOT public.community_dm_blocked(p_tenant, p_community, s.member_id, p_actor)))
      AND public.community_dm_active(p_tenant, p_community, p_actor) IS NOT NULL
  );
  PERFORM set_config('app.community_support_id', coalesce(prior, ''), true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.community_support_allowed(uuid,uuid,uuid,text) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.community_support_open_for_write(p_tenant uuid, p_community uuid, p_conversation uuid, p_actor text)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.community_support_id', true); result boolean;
BEGIN
  PERFORM set_config('app.community_support_id', p_community::text, true);
  result := public.community_support_allowed(p_tenant, p_community, p_conversation, p_actor)
    AND EXISTS (SELECT FROM public.community_support_threads s WHERE s.tenant_id = p_tenant
      AND s.community_id = p_community AND s.conversation_id = p_conversation AND s.closed_at IS NULL)
    AND NOT EXISTS (SELECT FROM public.community_memberships m WHERE m.tenant_id = p_tenant
      AND m.community_id = p_community AND m.user_id = p_actor AND m.muted_until > clock_timestamp());
  PERFORM set_config('app.community_support_id', coalesce(prior, ''), true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.community_support_open_for_write(uuid,uuid,uuid,text) FROM PUBLIC;
--> statement-breakpoint
-- Support shares the DM read and report surfaces. Pair-only operations never act on support threads.
DO $$
DECLARE patch record; definition text; updated text;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ('public.community_dm_participant_allowed(uuid,uuid,uuid)',
      $a$  ) INTO allowed;$a$,
      $b$    AND EXISTS (SELECT FROM public.community_dm_conversations d WHERE d.id = p_conversation AND d.tenant_id = p_tenant
      AND d.community_id = p_community AND d.pair_key NOT LIKE 'support:%')
  ) OR public.community_support_allowed(p_tenant, p_community, p_conversation, actor) INTO allowed;$b$),
    ('public.community_dm_visible(uuid,uuid,text)',
      $a$    AND own.hidden_at IS NULL$a$, $b$    AND c.pair_key NOT LIKE 'support:%' AND own.hidden_at IS NULL$b$),
    ('public.community_dm_write(text,uuid,text,text,uuid)',
      $a$AND c.id = p_conversation$a$, $b$AND c.id = p_conversation AND c.pair_key NOT LIKE 'support:%'$b$),
    ('public.community_dm_lock_conversation(uuid,uuid,uuid,text)',
      $a$      AND EXISTS(SELECT 1 FROM public.community_dm_participants p WHERE p.conversation_id = c.id AND p.user_id = p_actor AND p.left_at IS NULL)$a$,
      $b$      AND (CASE WHEN c.pair_key LIKE 'support:%' THEN public.community_support_allowed(p_tenant, p_community, p_conversation, p_actor)
        ELSE EXISTS(SELECT 1 FROM public.community_dm_participants p WHERE p.conversation_id = c.id AND p.user_id = p_actor AND p.left_at IS NULL) END)$b$),
    ('public.community_dm_change_message(text,uuid,text,text)',
      $a$    IF NOT public.community_dm_can_send$a$,
      $b$    IF conversation.pair_key LIKE 'support:%' THEN
      IF NOT public.community_support_open_for_write(ctx.tenant, ctx.community, conversation.id, actor) THEN
        RETURN public.community_chat_done('{"outcome":"not_available"}');
      END IF;
    ELSIF NOT public.community_dm_can_send$b$),
    ('public.community_dm_notify(uuid,uuid,uuid,text,text)',
      $a$DO UPDATE SET actor_count = community_notifications.actor_count + 1, updated_at = now();$a$,
      $b$DO UPDATE SET actor_count = community_notifications.actor_count + 1, updated_at = now(), actor_id = excluded.actor_id;$b$),
    ('public.community_dm_start_capped(uuid,uuid,text,timestamp with time zone,boolean)',
      $a$    AND created_at > p_stamp - interval '1 day'$a$,
      $b$    AND created_at > p_stamp - interval '1 day' AND pair_key NOT LIKE 'support:%'$b$),
    ('public.community_dm_notice_allowed(uuid,uuid,text,text)',
      $a$  INTO allowed;$a$,
      $b$    AND EXISTS (SELECT FROM public.community_dm_conversations d WHERE d.tenant_id = p_tenant AND d.community_id = p_community
      AND d.id::text = p_target AND (d.pair_key NOT LIKE 'support:%' OR public.community_support_allowed(p_tenant, p_community, d.id, actor)))
  INTO allowed;$b$)
  ) AS changes(signature, before, after)
  LOOP
    definition := pg_get_functiondef(patch.signature::regprocedure);
    updated := replace(definition, patch.before, patch.after);
    IF length(updated) - length(definition) <> length(patch.after) - length(patch.before) THEN
      RAISE EXCEPTION 'expected one support insertion point in %', patch.signature;
    END IF;
    EXECUTE updated;
  END LOOP;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.community_support_project(p_thread public.community_support_threads, p_actor text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object(
    'id', p_thread.conversation_id, 'memberId', p_thread.member_id,
    'status', CASE WHEN p_thread.closed_at IS NULL THEN 'open' ELSE 'closed' END,
    'assignedTo', CASE WHEN public.community_support_host(p_thread.tenant_id, p_thread.community_id, p_thread.assigned_to)
      THEN p_thread.assigned_to END,
    'lastMessageAt', d.last_message_at, 'createdAt', d.created_at,
    'unread', (SELECT count(*)::int FROM (SELECT FROM public.community_dm_messages m
      WHERE m.tenant_id = p_thread.tenant_id AND m.community_id = p_thread.community_id AND m.conversation_id = d.id
        AND m.author_id IS DISTINCT FROM p_actor AND m.deleted_at IS NULL AND m.seq > coalesce(p.last_read_seq, 0) LIMIT 100) capped)
  )
  FROM public.community_dm_conversations d LEFT JOIN public.community_dm_participants p
    ON p.conversation_id = d.id AND p.user_id = p_actor
  WHERE d.tenant_id = p_thread.tenant_id AND d.community_id = p_thread.community_id AND d.id = p_thread.conversation_id
$$;
REVOKE ALL ON FUNCTION public.community_support_project(public.community_support_threads,text) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.community_support_operate_impl(p_slug text, p_action text, p_id uuid, p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor text := nullif(current_setting('app.user_id', true), '');
  ctx record;
  thread public.community_support_threads;
  conversation_thread public.community_support_threads;
  conversation public.community_dm_conversations;
  saved public.community_dm_messages;
  recipient text;
  recipients text[];
  target text;
  host boolean;
  stamp timestamptz;
  body text;
  body_hash text;
  client uuid;
  retry_after integer;
  result jsonb;
  up_to bigint;
  missing constant jsonb := '{"outcome":"not_found"}';
  invalid constant jsonb := '{"outcome":"invalid"}';
  denied constant jsonb := '{"outcome":"forbidden"}';
  unavailable constant jsonb := '{"outcome":"not_available"}';
BEGIN
  SELECT * INTO ctx FROM public.community_chat_actor(p_slug);
  IF ctx.tenant IS NULL OR public.community_dm_active(ctx.tenant, ctx.community, actor) IS NULL THEN RETURN missing; END IF;
  host := public.community_support_host(ctx.tenant, ctx.community, actor);
  IF NOT host AND NOT public.community_user_can_read(ctx.tenant, ctx.community, actor) THEN RETURN missing; END IF;
  PERFORM set_config('app.community_support_id', ctx.community::text, true);
  IF p_action = 'list' THEN
    IF coalesce(p_input->>'scope', 'mine') = 'mine' THEN
      SELECT * INTO thread FROM public.community_support_threads s WHERE s.tenant_id = ctx.tenant AND s.community_id = ctx.community AND s.member_id = actor;
      RETURN jsonb_build_object('outcome', 'ok', 'thread', public.community_support_project(thread, actor), 'canManage', host);
    END IF;
    IF NOT host THEN RETURN denied; END IF;
    SELECT coalesce(jsonb_agg(q.item ORDER BY q.sort_at DESC, q.id DESC), '[]'::jsonb) INTO result FROM (
      SELECT public.community_support_project(s, actor) item, coalesce(d.last_message_at, d.created_at) sort_at, d.id
      FROM public.community_support_threads s JOIN public.community_dm_conversations d
        ON d.tenant_id = s.tenant_id AND d.community_id = s.community_id AND d.id = s.conversation_id
      WHERE s.tenant_id = ctx.tenant AND s.community_id = ctx.community
        AND (s.closed_at IS NOT NULL) = (p_input->>'status' = 'closed')
        AND public.community_support_allowed(ctx.tenant, ctx.community, s.conversation_id, actor)
        AND (coalesce(d.last_message_at, d.created_at), d.id) <
          (coalesce((p_input->>'beforeAt')::timestamptz, 'infinity'), coalesce((p_input->>'beforeId')::uuid, 'ffffffff-ffff-ffff-ffff-ffffffffffff'))
      ORDER BY sort_at DESC, d.id DESC LIMIT 51
    ) q;
    RETURN jsonb_build_object('outcome', 'ok', 'threads', result - 50, 'hasMore', jsonb_array_length(result) > 50);
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(actor || ctx.community::text));
  IF p_action = 'permission' THEN
    PERFORM public.community_dm_lock_members(ctx.tenant, ctx.community, ARRAY[actor, p_input->>'userId']);
    IF public.community_dm_active(ctx.tenant, ctx.community, actor) NOT IN ('owner','admin') THEN RETURN denied; END IF;
    UPDATE public.community_memberships SET can_manage_support = (p_input->>'enabled')::boolean
      WHERE tenant_id = ctx.tenant AND community_id = ctx.community AND user_id = p_input->>'userId'
        AND status = 'active' AND role = 'moderator';
    IF NOT FOUND THEN RETURN missing; END IF;
    INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata)
      VALUES (ctx.tenant, actor, CASE WHEN (p_input->>'enabled')::boolean THEN 'community.support.grant' ELSE 'community.support.revoke' END,
        ctx.community::text, jsonb_build_object('userId', p_input->>'userId'));
    RETURN jsonb_build_object('outcome', 'ok');
  END IF;
  IF p_action = 'open' THEN
    SELECT * INTO thread FROM public.community_support_threads s WHERE s.tenant_id = ctx.tenant AND s.community_id = ctx.community AND s.member_id = actor;
    IF NOT FOUND THEN
      PERFORM public.community_dm_lock_members(ctx.tenant, ctx.community, ARRAY[actor]);
      IF NOT public.community_user_can_read(ctx.tenant, ctx.community, actor) THEN RETURN missing; END IF;
      INSERT INTO public.community_dm_conversations (tenant_id, community_id, pair_key, origin, started_by)
        VALUES (ctx.tenant, ctx.community, 'support:' || gen_random_uuid()::text, 'member', actor) RETURNING * INTO conversation;
      INSERT INTO public.community_support_threads (tenant_id, community_id, member_id, conversation_id)
        VALUES (ctx.tenant, ctx.community, actor, conversation.id) RETURNING * INTO thread;
      INSERT INTO public.community_dm_participants (tenant_id, community_id, conversation_id, user_id)
        VALUES (ctx.tenant, ctx.community, conversation.id, actor);
    END IF;
    RETURN jsonb_build_object('outcome', 'ok', 'thread', public.community_support_project(thread, actor));
  END IF;

  SELECT * INTO conversation FROM public.community_dm_conversations d
    WHERE d.tenant_id = ctx.tenant AND d.community_id = ctx.community AND d.id = p_id AND d.pair_key LIKE 'support:%' FOR UPDATE;
  IF NOT FOUND THEN RETURN missing; END IF;
  SELECT * INTO thread FROM public.community_support_threads s
    WHERE s.tenant_id = ctx.tenant AND s.community_id = ctx.community AND s.conversation_id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN missing; END IF;
  target := p_input->>'assignedTo';
  PERFORM public.community_dm_lock_members(ctx.tenant, ctx.community, ARRAY[actor, thread.member_id, target]);
  IF NOT public.community_support_allowed(ctx.tenant, ctx.community, p_id, actor) THEN RETURN missing; END IF;
  host := public.community_support_host(ctx.tenant, ctx.community, actor);
  IF p_action = 'update' THEN
    IF NOT host THEN RETURN denied; END IF;
    IF target IS NOT NULL AND (NOT public.community_support_host(ctx.tenant, ctx.community, target)
      OR public.community_dm_blocked(ctx.tenant, ctx.community, thread.member_id, target)) THEN RETURN invalid; END IF;
    UPDATE public.community_support_threads SET
      assigned_to = CASE WHEN p_input ? 'assignedTo' THEN target ELSE assigned_to END,
      closed_at = CASE p_input->>'status' WHEN 'open' THEN NULL WHEN 'closed' THEN coalesce(closed_at, now()) ELSE closed_at END
    WHERE tenant_id = ctx.tenant AND community_id = ctx.community AND conversation_id = p_id RETURNING * INTO conversation_thread;
    IF conversation_thread.assigned_to IS DISTINCT FROM thread.assigned_to THEN
      INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata)
        VALUES (ctx.tenant, actor, CASE WHEN conversation_thread.assigned_to IS NULL THEN 'community.support.unassign' ELSE 'community.support.assign' END,
          p_id::text, CASE WHEN conversation_thread.assigned_to IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('assignedTo', conversation_thread.assigned_to) END);
    END IF;
    IF (conversation_thread.closed_at IS NULL) <> (thread.closed_at IS NULL) THEN
      INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id)
        VALUES (ctx.tenant, actor, CASE WHEN conversation_thread.closed_at IS NULL THEN 'community.support.reopen' ELSE 'community.support.close' END, p_id::text);
    END IF;
    thread := conversation_thread;
    RETURN jsonb_build_object('outcome', 'ok', 'thread', public.community_support_project(thread, actor));
  END IF;

  IF p_action = 'read' THEN
    up_to := least(conversation.last_rev, (p_input->>'upTo')::bigint);
    IF up_to IS NULL OR up_to < 0 THEN RETURN invalid; END IF;
    INSERT INTO public.community_dm_participants (tenant_id, community_id, conversation_id, user_id, last_read_seq)
      VALUES (ctx.tenant, ctx.community, p_id, actor, up_to) ON CONFLICT (conversation_id, user_id)
      DO UPDATE SET last_read_seq = greatest(community_dm_participants.last_read_seq, excluded.last_read_seq);
    IF up_to = conversation.last_rev THEN
      UPDATE public.community_notifications SET read_at = now() WHERE tenant_id = ctx.tenant AND community_id = ctx.community
        AND recipient_id = actor AND kind = 'dm' AND target_type = 'dm_conversation' AND target_id = p_id::text AND read_at IS NULL;
    END IF;
    RETURN jsonb_build_object('outcome', 'ok', 'thread', public.community_support_project(thread, actor));
  END IF;
  IF p_action <> 'send' THEN RETURN invalid; END IF;
  body := p_input->>'body';
  client := (p_input->>'clientId')::uuid;
  IF body IS NULL OR body !~ '[^[:space:]]' OR length(body) NOT BETWEEN 1 AND 2000 OR client IS NULL THEN RETURN invalid; END IF;
  body_hash := encode(sha256(convert_to(body, 'UTF8')), 'hex');
  SELECT * INTO saved FROM public.community_dm_messages m WHERE m.tenant_id = ctx.tenant AND m.community_id = ctx.community
    AND m.author_id = actor AND m.client_id = client;
  IF FOUND THEN
    IF saved.conversation_id <> p_id OR saved.request_hash <> body_hash THEN RETURN '{"outcome":"client_id_conflict"}'; END IF;
    RETURN jsonb_build_object('outcome', 'ok', 'conversationId', p_id, 'message', public.community_dm_project(saved));
  END IF;
  IF thread.closed_at IS NOT NULL OR EXISTS (SELECT FROM public.community_memberships m WHERE m.tenant_id = ctx.tenant
    AND m.community_id = ctx.community AND m.user_id = actor AND m.muted_until > clock_timestamp()) THEN RETURN unavailable; END IF;

  IF actor = thread.member_id THEN
    SELECT array_agg(candidate.user_id ORDER BY candidate.user_id) INTO recipients FROM (
      SELECT m.user_id FROM public.community_memberships m WHERE m.tenant_id = ctx.tenant AND m.community_id = ctx.community AND m.status = 'active'
      UNION SELECT w.user_id FROM public.workspace_members w WHERE w.tenant_id = ctx.tenant) candidate
      WHERE candidate.user_id <> actor
        AND public.community_support_host(ctx.tenant, ctx.community, candidate.user_id)
        AND NOT public.community_dm_blocked(ctx.tenant, ctx.community, actor, candidate.user_id);
  ELSIF NOT public.community_dm_blocked(ctx.tenant, ctx.community, actor, thread.member_id) THEN
    recipients := ARRAY[thread.member_id];
  END IF;
  IF coalesce(cardinality(recipients), 0) = 0 THEN RETURN unavailable; END IF;

  stamp := clock_timestamp();
  retry_after := public.community_dm_message_retry_after(ctx.tenant, ctx.community, actor, stamp);
  IF retry_after IS NOT NULL THEN RETURN jsonb_build_object('outcome', 'rate_limited', 'retryAfter', retry_after); END IF;
  UPDATE public.community_dm_conversations SET last_rev = last_rev + 1, last_message_at = stamp, last_sender_id = actor
    WHERE id = p_id RETURNING * INTO conversation;
  INSERT INTO public.community_dm_messages (tenant_id, community_id, conversation_id, author_id, client_id, request_hash, body, seq, rev, created_at)
    VALUES (ctx.tenant, ctx.community, p_id, actor, client, body_hash, body, conversation.last_rev, conversation.last_rev, stamp) RETURNING * INTO saved;
  FOREACH recipient IN ARRAY recipients LOOP
    INSERT INTO public.community_dm_participants (tenant_id, community_id, conversation_id, user_id)
      VALUES (ctx.tenant, ctx.community, p_id, recipient) ON CONFLICT (conversation_id, user_id) DO UPDATE SET hidden_at = NULL
      WHERE community_dm_participants.hidden_at IS NOT NULL;
    PERFORM public.community_dm_notify(ctx.tenant, ctx.community, p_id, actor, recipient);
  END LOOP;
  RETURN jsonb_build_object('outcome', 'ok', 'conversationId', p_id, 'message', public.community_dm_project(saved));
END $$;
REVOKE ALL ON FUNCTION public.community_support_operate_impl(text,text,uuid,jsonb) FROM PUBLIC;
CREATE FUNCTION public.community_support_operate(p_slug text, p_action text, p_id uuid, p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  result := public.community_support_operate_impl(p_slug, p_action, p_id, p_input);
  PERFORM public.community_definer_reset();
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.community_support_operate(text,text,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_support_operate(text,text,uuid,jsonb) TO harvest_app;
--> statement-breakpoint
CREATE FUNCTION public.community_support_membership_deleted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous_tenant text := current_setting('app.community_definer_tenant', true);
  previous_community text := current_setting('app.community_support_id', true);
BEGIN
  -- Leaving, a ban or a removal keeps the thread and its authorship, like ordinary DMs (0136): the member simply loses access. Only
  -- deleting the membership (and so the account) removes the thread. A host who stops being active loses their assignments.
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status <> 'active' OR NEW.role <> 'moderator' THEN NEW.can_manage_support := false; END IF;
    IF NEW.status = 'active' OR OLD.status <> 'active' THEN RETURN NEW; END IF;
  END IF;
  PERFORM set_config('app.community_definer_tenant', OLD.tenant_id::text, true);
  PERFORM set_config('app.community_support_id', OLD.community_id::text, true);
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.community_dm_conversations d USING public.community_support_threads s
      WHERE d.id = s.conversation_id AND s.tenant_id = OLD.tenant_id AND s.community_id = OLD.community_id AND s.member_id = OLD.user_id;
  END IF;
  UPDATE public.community_support_threads SET assigned_to = NULL
    WHERE tenant_id = OLD.tenant_id AND community_id = OLD.community_id AND assigned_to = OLD.user_id;
  PERFORM set_config('app.community_definer_tenant', coalesce(previous_tenant, ''), true);
  PERFORM set_config('app.community_support_id', coalesce(previous_community, ''), true);
  IF TG_OP = 'UPDATE' THEN RETURN NEW; END IF;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.community_support_membership_deleted() FROM PUBLIC;
CREATE TRIGGER community_support_membership_deleted BEFORE DELETE OR UPDATE OF status, role ON public.community_memberships
  FOR EACH ROW EXECUTE FUNCTION public.community_support_membership_deleted();
--> statement-breakpoint
DO $$ DECLARE definition text; patched text;
  anchor constant text := $anchor$  LOOP
    IF pg_catalog.jsonb_array_length(section) > cap$anchor$;
  sections constant text := $sections$    UNION ALL
    SELECT 'communitySupportThreads', coalesce(jsonb_agg(x ORDER BY tenant_id, community_id, conversation_id), '[]') FROM (
      SELECT s.tenant_id, s.community_id, s.conversation_id, jsonb_build_object('ministryId', s.tenant_id, 'communityId', s.community_id,
        'conversationId', s.conversation_id, 'relationship', CASE WHEN s.member_id = actor THEN 'opened' ELSE 'assigned' END,
        'closedAt', s.closed_at) x
      FROM public.community_support_threads s WHERE actor IN (s.member_id, s.assigned_to)
      ORDER BY s.tenant_id, s.community_id, s.conversation_id LIMIT cap + 1) q
$sections$;
BEGIN
  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, anchor, sections || anchor);
  IF length(patched) - length(definition) <> length(sections) THEN RAISE EXCEPTION 'account_export: expected one section insertion point'; END IF;
  EXECUTE patched;
END $$;

--> statement-breakpoint
-- Leave no owner-policy flag active when shared definers switch scopes.
DO $$
DECLARE item record; definition text; patched text;
  anchor constant text := $anchor$'app.social_feed_hash'$anchor$;
  addition constant text := $flag$,'app.community_support_id'$flag$;
BEGIN
  FOR item IN SELECT unnest(ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()']) AS signature LOOP
    definition := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(definition, anchor, anchor || addition);
    IF pg_catalog.length(patched) - pg_catalog.length(definition) <> pg_catalog.length(addition) THEN
      RAISE EXCEPTION 'expected one scope reset insertion point in %', item.signature;
    END IF;
    EXECUTE patched;
  END LOOP;
END $$;
