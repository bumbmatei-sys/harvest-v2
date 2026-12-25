ALTER TABLE "community_live_events" ADD COLUMN "public_page" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- A livestream on the ministry's public page: only with the manager's own yes for that stream, and only while its community has a public page
-- (published, not hidden, so not archived either, and not paused). The public reader gives the title, the start, whether it is live, the time
-- zone and the community's public address; never the video, comments, viewers or names.
CREATE FUNCTION public.community_live_public_set(p_slug text, p_event uuid, p_on boolean) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE ctx record; page jsonb; actor text := nullif(current_setting('app.user_id', true), '');
BEGIN
  PERFORM public.community_definer_reset();
  page := public.community_public(p_slug, NULL);
  SELECT * INTO ctx FROM public.community_live_manager_context(p_slug);
  IF p_on IS NULL OR (p_on AND page IS NULL) THEN RAISE EXCEPTION 'live_invalid' USING ERRCODE='22023'; END IF;
  UPDATE public.community_live_events SET public_page = p_on, updated_at = now()
    WHERE tenant_id = ctx.o_tenant AND community_id = ctx.o_community AND id = p_event AND public_page IS DISTINCT FROM p_on;
  IF FOUND THEN
    INSERT INTO public.audit_logs(tenant_id, actor_id, action, target_id, metadata)
      VALUES (ctx.o_tenant, actor, 'community.live.public_page', p_event, jsonb_build_object('communityId', ctx.o_community, 'on', p_on));
  ELSIF NOT EXISTS (SELECT FROM public.community_live_events e WHERE e.tenant_id = ctx.o_tenant AND e.community_id = ctx.o_community AND e.id = p_event) THEN
    RAISE EXCEPTION 'live_not_found' USING ERRCODE='P0002';
  END IF;
  PERFORM public.community_definer_reset(); PERFORM set_config('app.live_community', '', true);
  RETURN p_on;
EXCEPTION WHEN OTHERS THEN
  PERFORM public.community_definer_reset(); PERFORM set_config('app.live_community', '', true); RAISE;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_live_public_set(text, uuid, boolean) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.community_live_public_set(text, uuid, boolean) TO harvest_app;--> statement-breakpoint
-- The one stream a published page shows: the live one, else the next announced one. An announced stream is over at its end, or twelve hours
-- after its start when it has none; a live one stops twelve hours after it started (the automatic end). A manager of the page (p_tenant) gets the
-- same answer for the editor's preview.
CREATE FUNCTION public.bio_public_live(p_handle text, p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior jsonb; target uuid; zone text; slugs text[]; ids uuid[]; stream record; result jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  IF p_handle IS NULL THEN
    IF actor IS NOT NULL AND EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor AND public.bio_role_can(public.access_role(m.tenant_id, m.user_id, 'website', m.role_id))) THEN
      target := p_tenant;
    END IF;
  ELSIF public.valid_bio_handle(p_handle) IS TRUE THEN
    prior := public.bio_scope_clear(false);
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT b.tenant_id INTO target FROM public.bio_pages b WHERE b.handle = p_handle AND b.status = 'published';
    PERFORM public.bio_scope_restore(prior);
  END IF;
  IF target IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.community_definer_tenant', target::text, true);
  SELECT w.time_zone INTO zone FROM public.workspaces w WHERE w.tenant_id = target;
  -- Read the list first: the page rule below clears the flags this read depends on.
  SELECT array_agg(id ORDER BY id), array_agg(slug ORDER BY id) INTO ids, slugs FROM public.communities WHERE tenant_id = target AND status = 'published' AND visibility <> 'hidden';
  FOR n IN 1 .. coalesce(cardinality(ids), 0) LOOP
    CONTINUE WHEN public.community_public(slugs[n], NULL) IS NULL;
    PERFORM set_config('app.community_definer_tenant', target::text, true);
    PERFORM set_config('app.live_community', ids[n]::text, true);
    SELECT e.id, e.title, e.scheduled_start, e.state = 'live' AS live INTO stream FROM public.community_live_events e
      WHERE e.tenant_id = target AND e.community_id = ids[n] AND e.public_page
        AND ((e.state = 'live' AND NOT public.community_live_auto_close_due(e.state, e.started_at, now()))
          OR (e.state = 'scheduled' AND coalesce(e.scheduled_end, e.scheduled_start + interval '12 hours') > now()))
      ORDER BY (e.state = 'live') DESC, e.scheduled_start, e.id LIMIT 1;
    IF FOUND AND (result IS NULL OR (stream.live AND NOT (result ->> 'live')::boolean)
      OR (stream.live = (result ->> 'live')::boolean AND stream.scheduled_start < (result ->> 'startsAt')::timestamptz)) THEN
      result := jsonb_build_object('id', stream.id, 'title', stream.title, 'startsAt', stream.scheduled_start, 'live', stream.live, 'timeZone', zone, 'community', slugs[n]);
    END IF;
  END LOOP;
  PERFORM public.community_definer_reset(); PERFORM set_config('app.live_community', '', true);
  RETURN result;
EXCEPTION WHEN OTHERS THEN
  PERFORM public.community_definer_reset(); PERFORM set_config('app.live_community', '', true); RAISE;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.bio_public_live(text, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.bio_public_live(text, uuid) TO harvest_app;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.community_live_projection(p public.community_live_events) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('id',(p).id,'community_id',(p).community_id,'title',(p).title,'provider_video_id',(p).provider_video_id,
 'scheduled_start',(p).scheduled_start,'scheduled_end',(p).scheduled_end,'state',(p).state,'comments_mode',(p).comments_mode,
 'cover_file_id',(p).cover_file_id,'prayers_enabled',(p).prayers_enabled,'reminder_minutes',(p).reminder_minutes,'public_page',(p).public_page,
 'started_at',(p).started_at,'ended_at',(p).ended_at,'version',(p).version,'created_at',(p).created_at,'updated_at',(p).updated_at)
$$;
