-- Uses the existing Live event, comment and report storage. Only the scoped projection is granted.
CREATE FUNCTION public.community_live_control_event(p public.community_live_events,p_now timestamptz) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object('id',p.id,'title',p.title,'state',p.state,'version',p.version,
    'scheduledStart',p.scheduled_start,'scheduledEnd',p.scheduled_end,'startedAt',p.started_at,'endedAt',p.ended_at,
    'commentsMode',p.comments_mode,'autoCloseDue',public.community_live_auto_close_due(p.state,p.started_at,p_now));
$$;
--> statement-breakpoint
CREATE FUNCTION public.community_live_control_room(p_slug text,p_event uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),''); ctx record; can_manage boolean;
  stamp timestamptz := clock_timestamp(); response jsonb;
BEGIN
  SELECT * INTO ctx FROM public.community_live_comment_context(p_slug,true);
  IF ctx.tenant IS NULL OR NOT public.community_chat_can(ctx.role,'chat:moderate') THEN
    RETURN public.community_live_comment_done(NULL);
  END IF;
  can_manage := public.community_chat_can(ctx.role,'chat:manage_channels');
  WITH active AS MATERIALIZED (
    SELECT e.* FROM public.community_live_events e WHERE e.tenant_id=ctx.tenant AND e.community_id=ctx.community AND e.state='live'
    ORDER BY e.started_at DESC,e.id LIMIT 1
  ), schedule AS MATERIALIZED (
    SELECT e.* FROM public.community_live_events e WHERE e.tenant_id=ctx.tenant AND e.community_id=ctx.community AND e.state='scheduled'
      AND e.scheduled_start>=stamp-interval '1 day' ORDER BY e.scheduled_start,e.id LIMIT 12
  ), selected AS MATERIALIZED (
    SELECT e.* FROM public.community_live_events e WHERE e.tenant_id=ctx.tenant AND e.community_id=ctx.community
      AND (can_manage OR e.state NOT IN ('draft','cancelled'))
      AND e.id=coalesce(p_event,(SELECT id FROM active),(SELECT id FROM schedule ORDER BY scheduled_start,id LIMIT 1))
  ), held AS MATERIALIZED (
    SELECT c.* FROM public.community_live_comments c JOIN selected e ON (c.tenant_id,c.community_id,c.event_id)=(e.tenant_id,e.community_id,e.id)
    WHERE c.state='held' AND c.author_id IS DISTINCT FROM actor
  ), reports AS MATERIALIZED (
    SELECT c.id AS comment_id,c.rev,c.state,count(*)::int AS reports,min(r.created_at) AS first_reported_at,
      array_agg(DISTINCT r.reason ORDER BY r.reason) AS reasons
    FROM selected e JOIN public.community_live_comments c ON (c.tenant_id,c.community_id,c.event_id)=(e.tenant_id,e.community_id,e.id)
    JOIN public.community_reports r ON (r.tenant_id,r.community_id,r.target_id)=(c.tenant_id,c.community_id,c.id::text)
    WHERE c.author_id IS DISTINCT FROM actor AND c.state<>'deleted' AND r.target_type='live_comment' AND r.status='open'
    GROUP BY c.id,c.rev,c.state
  )
  SELECT CASE WHEN p_event IS NOT NULL AND NOT EXISTS(SELECT 1 FROM selected) THEN NULL ELSE jsonb_build_object(
    'communityId',ctx.community,'canManage',can_manage,
    'activeEvent',(SELECT public.community_live_control_event(a::public.community_live_events,stamp) FROM active a),
    'selectedEvent',(SELECT public.community_live_control_event(e::public.community_live_events,stamp) FROM selected e),
    'schedule',(SELECT coalesce(jsonb_agg(public.community_live_control_event(s::public.community_live_events,stamp) ORDER BY s.scheduled_start,s.id),'[]'::jsonb) FROM schedule s),
    'queues',jsonb_build_object('heldCount',(SELECT count(*) FROM held),'reportedCommentCount',(SELECT count(*) FROM reports),
      'held',(SELECT coalesce(jsonb_agg(public.community_live_comment_project(h::public.community_live_comments,actor,true) ORDER BY h.seq),'[]'::jsonb)
        FROM (SELECT * FROM held ORDER BY seq LIMIT 20) h),
      'reports',(SELECT coalesce(jsonb_agg(jsonb_build_object('commentId',r.comment_id,'rev',r.rev::text,'state',r.state,
        'count',r.reports,'reasons',r.reasons,'firstReportedAt',r.first_reported_at) ORDER BY r.first_reported_at,r.comment_id),'[]'::jsonb)
        FROM (SELECT * FROM reports ORDER BY first_reported_at,comment_id LIMIT 20) r)
    )
  ) END INTO response;
  RETURN public.community_live_comment_done(response);
EXCEPTION WHEN OTHERS THEN PERFORM public.community_definer_reset(); RAISE;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_live_control_event(public.community_live_events,timestamptz),
  public.community_live_control_room(text,uuid) FROM PUBLIC, harvest_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='harvest_worker') THEN
    REVOKE ALL ON FUNCTION public.community_live_control_event(public.community_live_events,timestamptz),
      public.community_live_control_room(text,uuid) FROM harvest_worker;
  END IF;
END $$;
GRANT EXECUTE ON FUNCTION public.community_live_control_room(text,uuid) TO harvest_app;
