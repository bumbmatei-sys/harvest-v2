CREATE TABLE "community_live_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"community_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"author_id" text,
	"client_id" uuid NOT NULL,
	"body" text,
	"body_hash" text,
	"state" text NOT NULL,
	"held_reason" text,
	"was_visible" boolean NOT NULL,
	"pinned_at" timestamp with time zone,
	"seq" bigint NOT NULL,
	"rev" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_live_comment_client" UNIQUE("tenant_id","community_id","event_id","author_id","client_id"),
	CONSTRAINT "community_live_comment_revision" CHECK ("community_live_comments"."seq" > 0 and "community_live_comments"."rev" >= "community_live_comments"."seq"),
	CONSTRAINT "community_live_comment_state" CHECK ("community_live_comments"."state" in ('visible', 'held', 'hidden', 'deleted') and ("community_live_comments"."state" <> 'visible' or "community_live_comments"."was_visible") and ("community_live_comments"."pinned_at" is null or "community_live_comments"."state" = 'visible')),
	CONSTRAINT "community_live_comment_hold" CHECK (("community_live_comments"."state" = 'held') = ("community_live_comments"."held_reason" is not null) and ("community_live_comments"."held_reason" is null or "community_live_comments"."held_reason" in ('mode', 'banned_word', 'first_post', 'moderator'))),
	CONSTRAINT "community_live_comment_body" CHECK (("community_live_comments"."state" = 'deleted' and "community_live_comments"."body" is null and "community_live_comments"."body_hash" is null) or
    ("community_live_comments"."state" <> 'deleted' and "community_live_comments"."body" is not null and length("community_live_comments"."body") between 1 and 300 and octet_length("community_live_comments"."body") <= 1200 and "community_live_comments"."body_hash" ~ '^[0-9a-f]{64}$' and "community_live_comments"."body_hash" is not null))
);
--> statement-breakpoint
ALTER TABLE "community_moderation_actions" DROP CONSTRAINT "community_moderation_action";--> statement-breakpoint
ALTER TABLE "community_moderation_actions" DROP CONSTRAINT "community_moderation_target";--> statement-breakpoint
ALTER TABLE "community_reports" DROP CONSTRAINT "community_report_target";--> statement-breakpoint
ALTER TABLE "community_live_events" ADD COLUMN "comment_rev" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "community_live_events" ADD CONSTRAINT "community_live_event_scope" UNIQUE("tenant_id","community_id","id");--> statement-breakpoint
ALTER TABLE "community_live_comments" ADD CONSTRAINT "community_live_comments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_live_comments" ADD CONSTRAINT "community_live_comment_event_fk" FOREIGN KEY ("tenant_id","community_id","event_id") REFERENCES "public"."community_live_events"("tenant_id","community_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "community_live_comment_seq" ON "community_live_comments" USING btree ("tenant_id","community_id","event_id","seq");--> statement-breakpoint
CREATE UNIQUE INDEX "community_live_comment_rev" ON "community_live_comments" USING btree ("tenant_id","community_id","event_id","rev");--> statement-breakpoint
CREATE UNIQUE INDEX "community_live_comment_pinned" ON "community_live_comments" USING btree ("tenant_id","community_id","event_id") WHERE "community_live_comments"."pinned_at" is not null;--> statement-breakpoint
CREATE INDEX "community_live_comment_author_recent" ON "community_live_comments" USING btree ("community_id","author_id","created_at");--> statement-breakpoint
CREATE INDEX "community_live_comment_recent" ON "community_live_comments" USING btree ("community_id","created_at");--> statement-breakpoint
ALTER TABLE "community_moderation_actions" ADD CONSTRAINT "community_moderation_action" CHECK ("community_moderation_actions"."action" in ('report_dismiss', 'report_remove', 'held_approve', 'held_reject', 'mute', 'unmute', 'ban', 'unban', 'warn', 'appeal_approve', 'appeal_decline', 'message_remove', 'message_restore', 'message_pin', 'message_unpin', 'dm_evidence_view', 'report_expire', 'report_action', 'live_comment_approve', 'live_comment_hold', 'live_comment_hide', 'live_comment_delete', 'live_comment_pin', 'live_comment_unpin'));--> statement-breakpoint
ALTER TABLE "community_moderation_actions" ADD CONSTRAINT "community_moderation_target" CHECK ("community_moderation_actions"."target_type" in ('post', 'comment', 'member', 'message', 'dm_message', 'live_comment'));--> statement-breakpoint
ALTER TABLE "community_reports" ADD CONSTRAINT "community_report_target" CHECK ("community_reports"."target_type" in ('post', 'comment', 'member', 'message', 'dm_message', 'live_comment') and length("community_reports"."target_id") between 1 and 200);
--> statement-breakpoint
-- Like private-message reports, Live reports are rendered through their scoped host projection.
-- Existing host and workspace SELECT policies must not expose reporter identities or own reports.
CREATE POLICY community_live_reports_private ON public.community_reports
AS RESTRICTIVE FOR SELECT TO harvest_app USING (target_type <> 'live_comment');
--> statement-breakpoint
-- All comment reads and writes go through the scoped definers below. The application and
-- worker roles have no comment-table grants, including for their own rows.
ALTER TABLE public.community_live_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_live_comments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_live_comments FROM PUBLIC, harvest_app;
DO $$
BEGIN
  -- Worker provisioning is external and may happen after a fresh migration run.
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='harvest_worker') THEN
    REVOKE ALL ON public.community_live_comments FROM harvest_worker;
  END IF;
  EXECUTE format($policy$CREATE POLICY community_live_comments_scope ON public.community_live_comments TO %I
    USING (tenant_id=nullif(current_setting('app.community_definer_tenant',true),'')::uuid
      AND community_id=nullif(current_setting('app.live_community',true),'')::uuid)
    WITH CHECK (tenant_id=nullif(current_setting('app.community_definer_tenant',true),'')::uuid
      AND community_id=nullif(current_setting('app.live_community',true),'')::uuid)$policy$,current_user);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.community_live_comment_context(p_slug text, p_lock boolean,
  OUT tenant uuid, OUT community uuid, OUT role text, OUT member_role text, OUT muted boolean,
  OUT banned_words text[], OUT hold_first boolean) RETURNS record
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),'');
BEGIN
  PERFORM public.community_definer_reset();
  IF actor IS NULL THEN RETURN; END IF;
  PERFORM set_config('app.community_resolve_slug',coalesce(p_slug,''),true);
  SELECT c.tenant_id,c.id,c.banned_words,c.hold_first_posts INTO tenant,community,banned_words,hold_first
    FROM public.communities c WHERE c.slug=p_slug AND c.status='published';
  IF tenant IS NULL THEN RETURN; END IF;
  PERFORM set_config('app.community_definer_tenant',tenant::text,true);
  PERFORM set_config('app.live_community',community::text,true);
  IF p_lock THEN
    PERFORM 1 FROM public.workspace_members w WHERE w.tenant_id=tenant AND w.user_id=actor FOR SHARE;
    PERFORM 1 FROM public.community_memberships m WHERE m.tenant_id=tenant AND m.community_id=community AND m.user_id=actor FOR SHARE;
  END IF;
  role := public.community_chat_role(tenant,community,actor);
  IF role IS NULL THEN tenant := NULL; RETURN; END IF;
  SELECT m.role,coalesce(m.muted_until>clock_timestamp(),false) INTO member_role,muted
  FROM public.community_memberships m WHERE m.tenant_id=tenant AND m.community_id=community AND m.user_id=actor AND m.status='active';
END $$;
--> statement-breakpoint
CREATE FUNCTION public.community_live_comment_done(p_result jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  PERFORM public.community_definer_reset();
  RETURN p_result;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.community_live_comment_project(p_row public.community_live_comments, p_actor text, p_moderator boolean) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE base jsonb := jsonb_build_object('id',p_row.id,'seq',p_row.seq::text,'rev',p_row.rev::text);
  mine boolean := p_actor IS NOT NULL AND p_row.author_id IS NOT DISTINCT FROM p_actor;
  author_name text;
BEGIN
  IF p_row.state='deleted' OR NOT p_moderator AND NOT (p_row.state='visible' OR p_row.state='held' AND mine) THEN
    RETURN base || jsonb_build_object('state','removed');
  END IF;
  SELECT nullif(u.name,'') INTO author_name FROM public.users u WHERE u.id=p_row.author_id;
  RETURN base || jsonb_build_object('state',p_row.state,'body',p_row.body,'authorName',author_name,'mine',mine,
    'createdAt',p_row.created_at,'pinnedAt',p_row.pinned_at)
    || CASE WHEN p_moderator THEN jsonb_build_object('heldReason',p_row.held_reason) ELSE '{}'::jsonb END;
END $$;
--> statement-breakpoint
-- Reuse the database-backed fixed-window limiter store. Keys are hashes of the checked
-- scope and actor, and never contain request data or unauthenticated identifiers.
CREATE FUNCTION public.community_live_poll_charge(p_key text,p_max integer,p_stamp bigint) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
  INSERT INTO public.rate_limits(id,key,count,last_request)
  VALUES (gen_random_uuid()::text,'live-comments:' || encode(sha256(convert_to(p_key,'UTF8')),'hex'),1,p_stamp)
  ON CONFLICT (key) DO UPDATE SET
    count=CASE WHEN rate_limits.last_request<=p_stamp-60000 THEN 1 ELSE least(rate_limits.count+1,p_max+1) END,
    last_request=CASE WHEN rate_limits.last_request<=p_stamp-60000 THEN p_stamp ELSE rate_limits.last_request END
  RETURNING count <= p_max
$$;
--> statement-breakpoint
CREATE FUNCTION public.community_live_comment_poll(p_slug text,p_event uuid,p_since bigint,p_staff boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),''); ctx record; event_row public.community_live_events%ROWTYPE;
  stamp bigint := (extract(epoch FROM clock_timestamp())*1000)::bigint; result jsonb;
BEGIN
  SELECT * INTO ctx FROM public.community_live_comment_context(p_slug,false);
  IF ctx.tenant IS NULL OR p_staff IS NULL OR p_staff AND NOT public.community_chat_can(ctx.role,'chat:moderate') THEN
    RETURN public.community_live_comment_done('{"outcome":"not_found"}');
  END IF;
  SELECT * INTO event_row FROM public.community_live_events e WHERE e.tenant_id=ctx.tenant AND e.community_id=ctx.community AND e.id=p_event;
  IF NOT FOUND OR NOT public.community_live_in_window(event_row.state,event_row.scheduled_start,event_row.ended_at,clock_timestamp()) THEN
    RETURN public.community_live_comment_done('{"outcome":"not_found"}');
  END IF;
  IF p_since IS NULL OR p_since<0 THEN RETURN public.community_live_comment_done('{"outcome":"invalid"}'); END IF;
  -- Each viewer has their own budget. The shared community budget protects the database and
  -- never applies to hosts, so a busy stream cannot lock moderators out. Both caps still need
  -- load-test evidence before activation.
  IF NOT public.community_live_poll_charge(ctx.community::text || ':actor:' || actor,60,stamp)
    OR NOT p_staff AND NOT public.community_live_poll_charge(ctx.community::text,6000,stamp) THEN
    RETURN public.community_live_comment_done('{"outcome":"rate_limited","retryAfter":60}');
  END IF;
  IF random()<0.01 THEN
    DELETE FROM public.rate_limits WHERE id IN (SELECT id FROM public.rate_limits
      WHERE key LIKE 'live-comments:%' AND last_request<=stamp-60000 LIMIT 50 FOR UPDATE SKIP LOCKED);
  END IF;
  WITH bounded AS MATERIALIZED (
    SELECT c.* FROM public.community_live_comments c
    WHERE c.tenant_id=ctx.tenant AND c.community_id=ctx.community AND c.event_id=p_event AND c.rev>p_since
      AND (p_staff OR c.was_visible OR c.author_id=actor)
    ORDER BY c.rev LIMIT 51
  ), page AS (SELECT * FROM bounded ORDER BY rev LIMIT 50)
  SELECT jsonb_build_object('outcome','ok','eventState',event_row.state,'cursor',coalesce(max(p.rev),p_since)::text,
    'comments',coalesce(jsonb_agg(public.community_live_comment_project(p::public.community_live_comments,actor,p_staff) ORDER BY p.rev),'[]'::jsonb),
    'hasMore',(SELECT count(*)>50 FROM bounded)) INTO result FROM page p;
  RETURN public.community_live_comment_done(result);
EXCEPTION WHEN OTHERS THEN PERFORM public.community_definer_reset(); RAISE;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.community_live_comment_post(p_slug text,p_event uuid,p_client uuid,p_body text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),''); ctx record; event_row public.community_live_events%ROWTYPE;
  saved public.community_live_comments%ROWTYPE; next_rev bigint; held text; fingerprint text; stamp timestamptz;
BEGIN
  SELECT * INTO ctx FROM public.community_live_comment_context(p_slug,true);
  IF ctx.tenant IS NULL OR ctx.member_role IS NULL OR NOT public.community_user_can_read(ctx.tenant,ctx.community,actor) THEN
    RETURN public.community_live_comment_done('{"outcome":"not_found"}');
  END IF;
  IF ctx.muted THEN RETURN public.community_live_comment_done('{"outcome":"forbidden"}'); END IF;
  p_body := btrim(p_body, E' \t\r\n');
  IF p_client IS NULL OR p_body IS NULL OR length(p_body) NOT BETWEEN 1 AND 300 OR octet_length(p_body)>1200
    OR regexp_replace(p_body,E'[\t\n\r]','','g') ~ '[[:cntrl:]]' THEN
    RETURN public.community_live_comment_done('{"outcome":"invalid"}');
  END IF;
  -- The scoped posting cap must serialize across events in the same community.
  PERFORM pg_advisory_xact_lock(hashtextextended('community-live-comments:' || ctx.community::text,0));
  -- Every revision is assigned with this row locked until commit. A waiting transaction
  -- cannot publish a higher revision ahead of a lower one.
  SELECT * INTO event_row FROM public.community_live_events e WHERE e.tenant_id=ctx.tenant AND e.community_id=ctx.community AND e.id=p_event FOR UPDATE;
  IF NOT FOUND OR NOT public.community_live_in_window(event_row.state,event_row.scheduled_start,event_row.ended_at,clock_timestamp()) THEN
    RETURN public.community_live_comment_done('{"outcome":"not_found"}');
  END IF;
  fingerprint := encode(sha256(convert_to(p_body,'UTF8')),'hex');
  SELECT * INTO saved FROM public.community_live_comments c WHERE c.tenant_id=ctx.tenant AND c.community_id=ctx.community
    AND c.event_id=p_event AND c.author_id=actor AND c.client_id=p_client;
  IF FOUND THEN
    IF saved.body_hash IS DISTINCT FROM fingerprint THEN RETURN public.community_live_comment_done('{"outcome":"conflict"}'); END IF;
    RETURN public.community_live_comment_done(jsonb_build_object('outcome','ok','comment',public.community_live_comment_project(saved,actor,false),'replayed',true));
  END IF;
  IF event_row.state<>'live' OR event_row.comments_mode='off' THEN RETURN public.community_live_comment_done('{"outcome":"closed"}'); END IF;
  stamp := clock_timestamp();
  IF EXISTS(SELECT 1 FROM public.community_live_comments c WHERE c.tenant_id=ctx.tenant AND c.community_id=ctx.community
    AND c.author_id=actor AND c.created_at>stamp-interval '5 seconds') THEN
    RETURN public.community_live_comment_done('{"outcome":"rate_limited","retryAfter":5}');
  END IF;
  IF (SELECT count(*) FROM public.community_live_comments c WHERE c.tenant_id=ctx.tenant AND c.community_id=ctx.community
    AND c.author_id=actor AND c.created_at>stamp-interval '10 minutes')>=30 THEN
    RETURN public.community_live_comment_done('{"outcome":"rate_limited","retryAfter":600}');
  END IF;
  IF (SELECT count(*) FROM public.community_live_comments c WHERE c.tenant_id=ctx.tenant AND c.community_id=ctx.community
    AND c.created_at>stamp-interval '1 minute')>=300 THEN
    RETURN public.community_live_comment_done('{"outcome":"rate_limited","retryAfter":60}');
  END IF;
  held := CASE
    WHEN public.community_banned_word_match(p_body,ctx.banned_words) THEN 'banned_word'
    WHEN event_row.comments_mode='held' THEN 'mode'
    WHEN ctx.hold_first AND ctx.member_role='member' AND NOT EXISTS (
      SELECT 1 FROM public.community_live_comments c WHERE c.tenant_id=ctx.tenant AND c.community_id=ctx.community AND c.author_id=actor
        AND c.state='visible'
    ) THEN 'first_post'
    END;
  UPDATE public.community_live_events e SET comment_rev=e.comment_rev+1 WHERE e.tenant_id=ctx.tenant AND e.id=p_event RETURNING comment_rev INTO next_rev;
  INSERT INTO public.community_live_comments(tenant_id,community_id,event_id,author_id,client_id,body,body_hash,state,held_reason,was_visible,seq,rev,created_at)
    VALUES(ctx.tenant,ctx.community,p_event,actor,p_client,p_body,fingerprint,CASE WHEN held IS NULL THEN 'visible' ELSE 'held' END,
      held,held IS NULL,next_rev,next_rev,stamp) RETURNING * INTO saved;
  RETURN public.community_live_comment_done(jsonb_build_object('outcome','ok','comment',public.community_live_comment_project(saved,actor,false),'replayed',false));
EXCEPTION WHEN OTHERS THEN PERFORM public.community_definer_reset(); RAISE;
END $$;

--> statement-breakpoint
CREATE FUNCTION public.community_live_comment_moderate(p_slug text,p_event uuid,p_comment uuid,p_rev bigint,p_action text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),''); ctx record; event_row public.community_live_events%ROWTYPE;
  comment_row public.community_live_comments%ROWTYPE; next_rev bigint; next_state text; removed_pin uuid; removed_author text; prior_rev bigint;
BEGIN
  SELECT * INTO ctx FROM public.community_live_comment_context(p_slug,true);
  IF ctx.tenant IS NULL OR NOT public.community_chat_can(ctx.role,'chat:moderate') THEN
    RETURN public.community_live_comment_done('{"outcome":"not_found"}');
  END IF;
  IF p_rev IS NULL OR p_rev<1 OR p_action IS NULL OR p_action NOT IN ('approve','hold','hide','delete','pin','unpin','dismiss') THEN
    RETURN public.community_live_comment_done('{"outcome":"invalid"}');
  END IF;
  SELECT * INTO event_row FROM public.community_live_events e WHERE e.tenant_id=ctx.tenant AND e.community_id=ctx.community AND e.id=p_event FOR UPDATE;
  IF NOT FOUND THEN RETURN public.community_live_comment_done('{"outcome":"not_found"}'); END IF;
  SELECT * INTO comment_row FROM public.community_live_comments c
    WHERE c.tenant_id=ctx.tenant AND c.community_id=ctx.community AND c.event_id=p_event AND c.id=p_comment;
  IF NOT FOUND THEN RETURN public.community_live_comment_done('{"outcome":"not_found"}'); END IF;
  IF comment_row.rev<>p_rev THEN RETURN public.community_live_comment_done('{"outcome":"conflict"}'); END IF;
  IF comment_row.state='deleted' OR p_action IN ('pin','unpin') AND comment_row.state<>'visible' THEN
    RETURN public.community_live_comment_done('{"outcome":"closed"}');
  END IF;
  /* Hosts can moderate the feed, but do not decide reports of their own content. */
  IF comment_row.author_id=actor AND EXISTS(SELECT 1 FROM public.community_reports r
    WHERE r.tenant_id=ctx.tenant AND r.community_id=ctx.community AND r.target_type='live_comment'
      AND r.target_id=p_comment::text AND r.status='open') THEN
    RETURN public.community_live_comment_done('{"outcome":"forbidden"}');
  END IF;
  /* As in chat and the held queue: no one decides about their own comment, and holding,
     hiding or deleting needs a higher community rank than the author's. */
  IF comment_row.author_id=actor AND p_action IN ('approve','hold','hide','dismiss')
    OR comment_row.author_id IS DISTINCT FROM actor AND p_action IN ('hold','hide','delete')
      AND public.community_chat_rank(public.community_chat_role(ctx.tenant,ctx.community,comment_row.author_id))
        >=public.community_chat_rank(ctx.role) THEN
    RETURN public.community_live_comment_done('{"outcome":"forbidden"}');
  END IF;
  /* Showing a hidden comment again is a restore, as in chat: owners and admins only. */
  IF p_action='approve' AND comment_row.state='hidden' AND NOT public.community_chat_can(ctx.role,'chat:restore') THEN
    RETURN public.community_live_comment_done('{"outcome":"forbidden"}');
  END IF;
  /* Unpinning, or pinning over, someone else's pin needs a higher rank than its author. */
  IF p_action IN ('pin','unpin') AND EXISTS(SELECT 1 FROM public.community_live_comments c
    WHERE c.tenant_id=ctx.tenant AND c.community_id=ctx.community AND c.event_id=p_event AND c.pinned_at IS NOT NULL
      AND (p_action='pin' AND c.id<>p_comment OR p_action='unpin' AND c.id=p_comment)
      AND c.author_id IS DISTINCT FROM actor
      AND public.community_chat_rank(public.community_chat_role(ctx.tenant,ctx.community,c.author_id))>=public.community_chat_rank(ctx.role)) THEN
    RETURN public.community_live_comment_done('{"outcome":"forbidden"}');
  END IF;
  /* Dismissing keeps the comment as it is and closes its open reports, so a reviewed
     report leaves the host queue without removing content. */
  IF p_action='dismiss' THEN
    UPDATE public.community_reports r SET status='dismissed',decided_by=actor,decided_at=clock_timestamp()
      WHERE r.tenant_id=ctx.tenant AND r.community_id=ctx.community AND r.target_type='live_comment'
        AND r.target_id=p_comment::text AND r.status='open';
    IF FOUND THEN
      PERFORM public.community_moderation_log(ctx.tenant,ctx.community,'report_dismiss','live_comment',p_comment::text,comment_row.author_id,
        jsonb_build_object('eventId',p_event,'rev',comment_row.rev::text));
    END IF;
    RETURN public.community_live_comment_done(jsonb_build_object('outcome','ok','comment',public.community_live_comment_project(comment_row,actor,true)));
  END IF;
  next_state := CASE p_action WHEN 'approve' THEN 'visible' WHEN 'hold' THEN 'held' WHEN 'hide' THEN 'hidden'
    WHEN 'delete' THEN 'deleted' ELSE comment_row.state END;
  IF next_state=comment_row.state AND (p_action='pin' AND comment_row.pinned_at IS NOT NULL
    OR p_action='unpin' AND comment_row.pinned_at IS NULL OR p_action NOT IN ('pin','unpin')) THEN
    RETURN public.community_live_comment_done(jsonb_build_object('outcome','ok','comment',public.community_live_comment_project(comment_row,actor,true)));
  END IF;

  next_rev := event_row.comment_rev;
  IF p_action='pin' THEN
    UPDATE public.community_live_comments c SET pinned_at=NULL,rev=next_rev+1
      WHERE c.tenant_id=ctx.tenant AND c.community_id=ctx.community AND c.event_id=p_event AND c.pinned_at IS NOT NULL RETURNING c.id,c.author_id INTO removed_pin,removed_author;
    IF FOUND THEN
      next_rev := next_rev+1;
      PERFORM public.community_moderation_log(ctx.tenant,ctx.community,'live_comment_unpin','live_comment',removed_pin::text,removed_author,
        jsonb_build_object('eventId',p_event,'rev',next_rev::text));
    END IF;
  END IF;
  next_rev := next_rev+1;
  prior_rev := comment_row.rev;
  UPDATE public.community_live_comments c SET
    state=next_state, body=CASE WHEN next_state='deleted' THEN NULL ELSE c.body END,
    body_hash=CASE WHEN next_state='deleted' THEN NULL ELSE c.body_hash END,
    was_visible=c.was_visible OR next_state='visible',
    held_reason=CASE WHEN next_state='held' THEN 'moderator' END,
    pinned_at=CASE WHEN p_action='pin' THEN clock_timestamp() WHEN p_action='unpin' OR next_state<>'visible' THEN NULL ELSE c.pinned_at END,
    rev=next_rev
    WHERE c.tenant_id=ctx.tenant AND c.community_id=ctx.community AND c.event_id=p_event AND c.id=p_comment RETURNING * INTO comment_row;
  UPDATE public.community_live_events e SET comment_rev=next_rev WHERE e.tenant_id=ctx.tenant AND e.id=p_event;
  IF p_action IN ('hide','delete') THEN
    UPDATE public.community_reports r SET status='actioned',decided_by=actor,decided_at=clock_timestamp()
      WHERE r.tenant_id=ctx.tenant AND r.community_id=ctx.community AND r.target_type='live_comment'
        AND r.target_id=p_comment::text AND r.status='open';
  END IF;
  PERFORM public.community_moderation_log(ctx.tenant,ctx.community,'live_comment_' || p_action,'live_comment',p_comment::text,comment_row.author_id,
    jsonb_build_object('eventId',p_event,'fromRev',prior_rev::text,'rev',next_rev::text));
  RETURN public.community_live_comment_done(jsonb_build_object('outcome','ok','comment',public.community_live_comment_project(comment_row,actor,true)));
EXCEPTION WHEN OTHERS THEN PERFORM public.community_definer_reset(); RAISE;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.community_live_comment_report(p_slug text,p_event uuid,p_comment uuid,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),''); ctx record; event_row public.community_live_events%ROWTYPE;
BEGIN
  SELECT * INTO ctx FROM public.community_live_comment_context(p_slug,true);
  IF ctx.tenant IS NULL OR ctx.member_role IS NULL OR NOT public.community_user_can_read(ctx.tenant,ctx.community,actor) THEN
    RETURN public.community_live_comment_done('{"outcome":"not_found"}');
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN ('spam','harassment','inappropriate','other') THEN
    RETURN public.community_live_comment_done('{"outcome":"invalid"}');
  END IF;
  SELECT * INTO event_row FROM public.community_live_events e WHERE e.tenant_id=ctx.tenant AND e.community_id=ctx.community AND e.id=p_event FOR UPDATE;
  IF NOT FOUND OR NOT public.community_live_in_window(event_row.state,event_row.scheduled_start,event_row.ended_at,clock_timestamp()) OR NOT EXISTS(
    SELECT 1 FROM public.community_live_comments c WHERE c.tenant_id=ctx.tenant AND c.community_id=ctx.community
      AND c.event_id=p_event AND c.id=p_comment AND c.state='visible' AND c.author_id IS DISTINCT FROM actor
  ) THEN RETURN public.community_live_comment_done('{"outcome":"not_found"}'); END IF;
  IF NOT EXISTS(SELECT 1 FROM public.community_reports r WHERE r.tenant_id=ctx.tenant AND r.community_id=ctx.community
    AND r.reporter_id=actor AND r.target_type='live_comment' AND r.target_id=p_comment::text AND r.status='open') THEN
    INSERT INTO public.community_reports(tenant_id,community_id,reporter_id,target_type,target_id,reason)
      VALUES(ctx.tenant,ctx.community,actor,'live_comment',p_comment::text,p_reason);
  END IF;
  RETURN public.community_live_comment_done('{"outcome":"ok","reported":true}');
EXCEPTION WHEN OTHERS THEN PERFORM public.community_definer_reset(); RAISE;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_live_comment_context(text,boolean),
  public.community_live_comment_done(jsonb),public.community_live_comment_project(public.community_live_comments,text,boolean),
  public.community_live_poll_charge(text,integer,bigint),
  public.community_live_comment_poll(text,uuid,bigint,boolean),
  public.community_live_comment_post(text,uuid,uuid,text),
  public.community_live_comment_moderate(text,uuid,uuid,bigint,text),
  public.community_live_comment_report(text,uuid,uuid,text) FROM PUBLIC,harvest_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='harvest_worker') THEN
    REVOKE ALL ON FUNCTION public.community_live_comment_context(text,boolean),
      public.community_live_comment_done(jsonb),public.community_live_comment_project(public.community_live_comments,text,boolean),
      public.community_live_poll_charge(text,integer,bigint),public.community_live_comment_poll(text,uuid,bigint,boolean),
      public.community_live_comment_post(text,uuid,uuid,text),public.community_live_comment_moderate(text,uuid,uuid,bigint,text),
      public.community_live_comment_report(text,uuid,uuid,text) FROM harvest_worker;
  END IF;
END $$;
GRANT EXECUTE ON FUNCTION public.community_live_comment_poll(text,uuid,bigint,boolean),
  public.community_live_comment_post(text,uuid,uuid,text),
  public.community_live_comment_moderate(text,uuid,uuid,bigint,text),
  public.community_live_comment_report(text,uuid,uuid,text) TO harvest_app;
--> statement-breakpoint
-- The legacy forum decider treats unknown targets as forum replies. Keep Live reports
-- confined to the Live decision boundary without replacing the existing procedure body.
DO $$
DECLARE
  target regprocedure := 'public.community_report_decide_forum(text,uuid,text)'::regprocedure;
  definition text := pg_catalog.pg_get_functiondef(target);
  needle text := $find$AND status = 'open' AND target_type <> 'dm_message';$find$;
  replacement text := $patch$AND status = 'open' AND target_type IN ('post','comment','member','message');$patch$;
BEGIN
  IF (length(definition) - length(replace(definition, needle, ''))) <> length(needle) THEN
    RAISE EXCEPTION 'Expected exactly one forum report scope check in %', target;
  END IF;
  EXECUTE replace(definition, needle, replacement);
END $$;
