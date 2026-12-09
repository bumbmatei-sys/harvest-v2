CREATE TABLE "community_live_heartbeats" (
	"tenant_id" uuid NOT NULL,
	"community_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"seen_at" timestamp with time zone NOT NULL,
	CONSTRAINT "community_live_heartbeats_tenant_id_community_id_event_id_user_id_pk" PRIMARY KEY("tenant_id","community_id","event_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "community_notifications" DROP CONSTRAINT "community_notification_kind";--> statement-breakpoint
ALTER TABLE "community_notifications" DROP CONSTRAINT "community_notification_target";--> statement-breakpoint
ALTER TABLE "community_live_heartbeats" ADD CONSTRAINT "community_live_heartbeat_event_fk" FOREIGN KEY ("tenant_id","community_id","event_id") REFERENCES "public"."community_live_events"("tenant_id","community_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_live_heartbeats" ADD CONSTRAINT "community_live_heartbeat_member_fk" FOREIGN KEY ("tenant_id","community_id","user_id") REFERENCES "public"."community_memberships"("tenant_id","community_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_live_heartbeat_seen_idx" ON "community_live_heartbeats" USING btree ("seen_at");--> statement-breakpoint
ALTER TABLE "community_notifications" ADD CONSTRAINT "community_notification_kind" CHECK ("community_notifications"."kind" in ('reply', 'thread_reply', 'like', 'application', 'warning', 'held_decision', 'appeal_decision', 'host_queue', 'chat_mention', 'chat_reply', 'dm', 'live'));--> statement-breakpoint
ALTER TABLE "community_notifications" ADD CONSTRAINT "community_notification_target" CHECK ("community_notifications"."target_type" in ('post', 'comment', 'application', 'warning', 'appeal', 'community', 'message', 'dm_conversation', 'channel', 'live') and length("community_notifications"."target_id") between 1 and 200);
--> statement-breakpoint
DO $$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.notification_area_lookup') || ',';
  addition constant text := quote_literal('app.live_heartbeat_purge') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_get_functiondef(signature::regprocedure);
    IF length(definition) - length(replace(definition,anchor,'')) <> length(anchor) THEN
      RAISE EXCEPTION 'expected one owner scope anchor in %',signature;
    END IF;
    EXECUTE replace(definition,anchor,anchor || addition);
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE public.community_live_heartbeats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_live_heartbeats FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_live_heartbeats FROM PUBLIC, harvest_app;
DO $$
DECLARE scoped constant text := $scope$
  tenant_id = nullif(current_setting('app.community_definer_tenant',true),'')::uuid
  AND community_id = nullif(current_setting('app.live_community',true),'')::uuid
$scope$;
  expired constant text := $expired$
    current_setting('app.live_heartbeat_purge',true) = 'on' AND seen_at < statement_timestamp() - interval '10 minutes'
$expired$;
  own_row constant text := $own$user_id = nullif(current_setting('app.user_id',true),'')$own$;
BEGIN
  EXECUTE format('CREATE POLICY live_heartbeat_read ON public.community_live_heartbeats FOR SELECT TO %I USING ((%s) OR (%s))',
    current_user,scoped,expired);
  EXECUTE format('CREATE POLICY live_heartbeat_insert ON public.community_live_heartbeats FOR INSERT TO %I WITH CHECK ((%s) AND (%s))',
    current_user,scoped,own_row);
  -- The purge needs to lock expired rows but may only delete them.
  EXECUTE format('CREATE POLICY live_heartbeat_update ON public.community_live_heartbeats FOR UPDATE TO %I USING (((%s) AND (%s)) OR (%s)) WITH CHECK ((%s) AND (%s))',
    current_user,scoped,own_row,expired,scoped,own_row);
  EXECUTE format('CREATE POLICY live_heartbeat_delete ON public.community_live_heartbeats FOR DELETE TO %I USING (%s)',current_user,expired);
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname='harvest_worker') THEN
    REVOKE ALL ON public.community_live_heartbeats FROM harvest_worker;
  END IF;
END $$;
--> statement-breakpoint
-- The first start is already serialized by the event update. The original state
-- and started_at make the notice one-shot even after notification retention runs.
CREATE FUNCTION public.community_live_first_start_notice() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  INSERT INTO public.community_notifications(tenant_id,community_id,recipient_id,kind,target_type,target_id,actor_id,detail)
  SELECT NEW.tenant_id,NEW.community_id,m.user_id,'live','live',NEW.id::text,
    nullif(current_setting('app.user_id',true),''),jsonb_build_object('eventId',NEW.id,'title',NEW.title)
  FROM public.community_memberships m
  WHERE m.tenant_id=NEW.tenant_id AND m.community_id=NEW.community_id AND m.status='active';
  -- The existing notification_area_gate skips inserts for Communities-off recipients.
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.community_live_first_start_notice() FROM PUBLIC, harvest_app;
CREATE TRIGGER community_live_first_start_notice AFTER UPDATE OF state ON public.community_live_events
  FOR EACH ROW WHEN (NEW.state='live' AND OLD.state='scheduled' AND OLD.started_at IS NULL)
  EXECUTE FUNCTION public.community_live_first_start_notice();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.community_live_transition_allowed(p_from text,p_to text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT p_from=p_to OR CASE p_from
    WHEN 'draft' THEN p_to IN ('scheduled','cancelled') WHEN 'scheduled' THEN p_to IN ('live','cancelled')
    WHEN 'live' THEN p_to='ended' WHEN 'ended' THEN p_to IN ('live','replay') WHEN 'replay' THEN p_to='ended' ELSE false END
$$;
--> statement-breakpoint
CREATE FUNCTION public.community_live_heartbeat(p_slug text,p_event uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),''); prior jsonb; ctx record;
  stamp timestamptz; recorded boolean;
BEGIN
  prior := public.blog_scope_clear();
  PERFORM set_config('app.user_id',coalesce(actor,''),true);
  SELECT * INTO ctx FROM public.community_live_comment_context(p_slug,true);
  IF ctx.tenant IS NULL OR ctx.member_role IS NULL THEN
    PERFORM public.blog_scope_restore(prior);
    RETURN NULL;
  END IF;

  -- Serialize against lifecycle writes, then record at most one timestamp per member.
  PERFORM FROM public.community_live_events e WHERE e.tenant_id=ctx.tenant AND e.community_id=ctx.community
    AND e.id=p_event AND e.state='live' AND public.community_live_in_window(e.state,e.scheduled_start,e.ended_at,clock_timestamp())
    FOR SHARE;
  IF NOT FOUND THEN
    PERFORM public.blog_scope_restore(prior);
    RETURN NULL;
  END IF;

  stamp := clock_timestamp();
  INSERT INTO public.community_live_heartbeats AS h(tenant_id,community_id,event_id,user_id,seen_at)
    VALUES(ctx.tenant,ctx.community,p_event,actor,stamp)
  ON CONFLICT (tenant_id,community_id,event_id,user_id) DO UPDATE SET seen_at=excluded.seen_at
    WHERE h.seen_at <= excluded.seen_at - interval '30 seconds';
  recorded := FOUND;
  PERFORM public.blog_scope_restore(prior);
  RETURN recorded;
EXCEPTION WHEN OTHERS THEN
  PERFORM public.blog_scope_restore(prior);
  RAISE;
END $$;
REVOKE ALL ON FUNCTION public.community_live_heartbeat(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_live_heartbeat(text,uuid) TO harvest_app;
--> statement-breakpoint
CREATE FUNCTION public.community_live_viewer_projection(p_event public.community_live_events,p_now timestamptz,p_can_manage boolean)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN p_can_manage AND p_event.state='live' THEN
    jsonb_build_object('viewerCount',(
      SELECT count(*) FROM public.community_live_heartbeats h
      JOIN public.community_memberships m USING (tenant_id,community_id,user_id)
      WHERE (h.tenant_id,h.community_id,h.event_id)=(p_event.tenant_id,p_event.community_id,p_event.id)
        AND m.status='active' AND h.seen_at >= p_now-interval '60 seconds'))
  ELSE '{}'::jsonb END
$$;
REVOKE ALL ON FUNCTION public.community_live_viewer_projection(public.community_live_events,timestamptz,boolean) FROM PUBLIC, harvest_app;
--> statement-breakpoint
CREATE FUNCTION public.community_live_purge_heartbeats() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE prior jsonb; removed integer;
BEGIN
  prior := public.blog_scope_clear();
  PERFORM set_config('app.live_heartbeat_purge','on',true);
  WITH expired AS (
    SELECT h.tenant_id,h.community_id,h.event_id,h.user_id FROM public.community_live_heartbeats h
    WHERE h.seen_at < statement_timestamp()-interval '10 minutes'
    ORDER BY h.seen_at LIMIT 5000 FOR UPDATE SKIP LOCKED
  )
  DELETE FROM public.community_live_heartbeats h USING expired e
   WHERE (h.tenant_id,h.community_id,h.event_id,h.user_id)=(e.tenant_id,e.community_id,e.event_id,e.user_id);
  GET DIAGNOSTICS removed = ROW_COUNT;
  PERFORM public.blog_scope_restore(prior);
  RETURN removed;
EXCEPTION WHEN OTHERS THEN
  PERFORM public.blog_scope_restore(prior);
  RAISE;
END $$;
REVOKE ALL ON FUNCTION public.community_live_purge_heartbeats() FROM PUBLIC, harvest_app;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname='harvest_worker') THEN
    GRANT EXECUTE ON FUNCTION public.community_live_purge_heartbeats() TO harvest_worker;
  END IF;
END $$;
--> statement-breakpoint
-- Preserve existing scoped projections and email behavior for all other kinds.
DO $$
DECLARE patch record; definition text;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ('public.community_live_save(text,uuid,integer,text,text,timestamptz,timestamptz,text,text)',
      'DECLARE ctx record;', 'DECLARE prior jsonb; ctx record;',1),
    ('public.community_live_save(text,uuid,integer,text,text,timestamptz,timestamptz,text,text)',
      ' SELECT * INTO ctx FROM public.community_live_manager_context(p_slug);',
      $new$ prior := public.blog_scope_clear();
 PERFORM set_config('app.user_id',coalesce(actor,''),true);
 SELECT * INTO ctx FROM public.community_live_manager_context(p_slug);$new$,1),
    ('public.community_live_save(text,uuid,integer,text,text,timestamptz,timestamptz,text,text)',
      $old$started_at=CASE WHEN p_state='live' AND oldrow.started_at IS NULL THEN now() ELSE oldrow.started_at END,
   ended_at=CASE WHEN oldrow.state='live' AND p_state='ended' THEN now() ELSE oldrow.ended_at END$old$,
      $new$started_at=CASE WHEN p_state='live' AND oldrow.state<>'live' THEN clock_timestamp() ELSE oldrow.started_at END,
   ended_at=CASE WHEN p_state='live' THEN NULL WHEN oldrow.state='live' AND p_state='ended' THEN now() ELSE oldrow.ended_at END$new$,1),
    ('public.community_live_save(text,uuid,integer,text,text,timestamptz,timestamptz,text,text)',
      $old$PERFORM public.community_definer_reset(); PERFORM set_config('app.live_community','',true);$old$,
      'PERFORM public.blog_scope_restore(prior);',2),
    ('public.community_live_control_room(text,uuid)',
      'ctx record; can_manage boolean;', 'prior jsonb; ctx record; can_manage boolean;',1),
    ('public.community_live_control_room(text,uuid)',
      '  SELECT * INTO ctx FROM public.community_live_comment_context(p_slug,true);',
      $new$  prior := public.blog_scope_clear();
  PERFORM set_config('app.user_id',coalesce(actor,''),true);
  SELECT * INTO ctx FROM public.community_live_comment_context(p_slug,true);$new$,1),
    ('public.community_live_control_room(text,uuid)',
      '    RETURN public.community_live_comment_done(NULL);',
      $new$    PERFORM public.blog_scope_restore(prior);
    RETURN NULL;$new$,1),
    ('public.community_live_control_room(text,uuid)',
      'public.community_live_control_event(a::public.community_live_events,stamp)',
      'public.community_live_control_event(a::public.community_live_events,stamp) || public.community_live_viewer_projection(a::public.community_live_events,stamp,can_manage)',1),
    ('public.community_live_control_room(text,uuid)',
      'public.community_live_control_event(e::public.community_live_events,stamp)',
      'public.community_live_control_event(e::public.community_live_events,stamp) || public.community_live_viewer_projection(e::public.community_live_events,stamp,can_manage)',1),
    ('public.community_live_control_room(text,uuid)',
      $old$  RETURN public.community_live_comment_done(response);
EXCEPTION WHEN OTHERS THEN PERFORM public.community_definer_reset(); RAISE;$old$,
      $new$  PERFORM public.blog_scope_restore(prior);
  RETURN response;
EXCEPTION WHEN OTHERS THEN PERFORM public.blog_scope_restore(prior); RAISE;$new$,1),
    ('public.community_email_enqueue(integer)',
      $old$n.kind NOT IN ('application', 'warning', 'held_decision', 'appeal_decision','dm')$old$,
      $new$n.kind NOT IN ('application', 'warning', 'held_decision', 'appeal_decision','dm','live')$new$,1),
    ('public.community_email_claim(integer)',
      'WHERE n.id = r.notification_id AND n.read_at IS NULL AND n.in_app',
      $new$WHERE n.id = r.notification_id AND n.read_at IS NULL AND n.in_app AND n.kind <> 'live'$new$,1),
    ('public.community_email_claim(integer)',
      $old$n.kind NOT IN ('application', 'warning', 'held_decision', 'appeal_decision','dm')$old$,
      $new$n.kind NOT IN ('application', 'warning', 'held_decision', 'appeal_decision','dm','live')$new$,1)
  ) AS p(signature,anchor,replacement,occurrences) LOOP
    definition := pg_get_functiondef(patch.signature::regprocedure);
    IF length(definition)-length(replace(definition,patch.anchor,'')) <> patch.occurrences*length(patch.anchor) THEN
      RAISE EXCEPTION 'community live: unexpected occurrence count in % for %',patch.signature,patch.anchor;
    END IF;
    EXECUTE replace(definition,patch.anchor,patch.replacement);
  END LOOP;
END $$;
