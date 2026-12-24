-- Livestream screens (founder-approved design, 23 Dec 2026): a cover, a prayer-request switch and an optional in-app reminder per livestream.
-- Reminders are the person's own event_notices rows (0321). There is still no scheduler: both are written or closed on a read.
ALTER TABLE "community_live_events" ADD COLUMN "cover_file_id" uuid;--> statement-breakpoint
ALTER TABLE "community_live_events" ADD COLUMN "prayers_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "community_live_events" ADD COLUMN "reminder_minutes" integer;--> statement-breakpoint
ALTER TABLE "community_live_events" ADD CONSTRAINT "community_live_events_cover_file_id_community_picture_files_id_fk" FOREIGN KEY ("cover_file_id") REFERENCES "public"."community_picture_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_live_events" ADD CONSTRAINT "community_live_reminder_minutes" CHECK ("community_live_events"."reminder_minutes" in (15, 60, 1440));--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.community_live_projection(p public.community_live_events) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('id',(p).id,'community_id',(p).community_id,'title',(p).title,'provider_video_id',(p).provider_video_id,
 'scheduled_start',(p).scheduled_start,'scheduled_end',(p).scheduled_end,'state',(p).state,'comments_mode',(p).comments_mode,
 'cover_file_id',(p).cover_file_id,'prayers_enabled',(p).prayers_enabled,'reminder_minutes',(p).reminder_minutes,
 'started_at',(p).started_at,'ended_at',(p).ended_at,'version',(p).version,'created_at',(p).created_at,'updated_at',(p).updated_at)
$$;--> statement-breakpoint
-- The ministry's time zone, in which every livestream time is shown, for anyone who may see or manage the community's livestreams.
CREATE FUNCTION public.community_live_zone(p_slug text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE c record; zone text;
BEGIN
  IF nullif(current_setting('app.user_id', true), '') IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.community_resolve_slug', coalesce(p_slug, ''), true);
  SELECT tenant_id, id, status INTO c FROM public.communities WHERE slug = p_slug;
  IF NOT FOUND THEN PERFORM public.community_definer_reset(); RETURN NULL; END IF;
  PERFORM set_config('app.community_definer_tenant', c.tenant_id::text, true);
  IF public.community_live_can_manage(c.tenant_id, c.id) OR (c.status = 'published' AND public.community_can_read(c.tenant_id, c.id)) THEN
    SELECT w.time_zone INTO zone FROM public.workspaces w WHERE w.tenant_id = c.tenant_id;
  END IF;
  PERFORM public.community_definer_reset(); RETURN zone;
EXCEPTION WHEN OTHERS THEN
  PERFORM public.community_definer_reset(); RAISE;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_live_zone(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.community_live_zone(text) TO harvest_app;--> statement-breakpoint
-- The three screen settings, by whoever manages the community's livestreams. The cover must be a ready upload of the same community.
CREATE FUNCTION public.community_live_options(p_slug text, p_event uuid, p_cover uuid, p_prayers boolean, p_reminder integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE ctx record; saved public.community_live_events%ROWTYPE; actor text := nullif(current_setting('app.user_id', true), '');
BEGIN
  SELECT * INTO ctx FROM public.community_live_manager_context(p_slug);
  IF p_prayers IS NULL OR (p_reminder IS NOT NULL AND p_reminder NOT IN (15, 60, 1440)) THEN RAISE EXCEPTION 'live_invalid' USING ERRCODE = '22023'; END IF;
  SELECT * INTO saved FROM public.community_live_events e WHERE e.tenant_id = ctx.o_tenant AND e.community_id = ctx.o_community AND e.id = p_event FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'live_not_found' USING ERRCODE = 'P0002'; END IF;
  IF p_cover IS NOT NULL AND p_cover IS DISTINCT FROM saved.cover_file_id THEN
    PERFORM set_config('app.community_picture_public', ctx.o_community::text, true);
    PERFORM 1 FROM public.community_picture_files f WHERE f.id = p_cover AND f.tenant_id = ctx.o_tenant AND f.community_id = ctx.o_community
      AND f.status = 'ready' AND f.retired_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'live_invalid' USING ERRCODE = '22023'; END IF;
  END IF;
  UPDATE public.community_live_events SET cover_file_id = p_cover, prayers_enabled = p_prayers, reminder_minutes = p_reminder, updated_at = now()
    WHERE tenant_id = ctx.o_tenant AND id = p_event RETURNING * INTO saved;
  INSERT INTO public.audit_logs(tenant_id, actor_id, action, target_id) VALUES (ctx.o_tenant, actor, 'community.live.options', p_event::text);
  PERFORM public.community_definer_reset(); PERFORM set_config('app.live_community', '', true);
  RETURN public.community_live_projection(saved);
EXCEPTION WHEN OTHERS THEN
  PERFORM public.community_definer_reset(); PERFORM set_config('app.live_community', '', true); RAISE;
END $$;--> statement-breakpoint
-- The cover's storage object for anyone who may see that livestream; the storage key only ever reaches the server.
CREATE FUNCTION public.community_live_cover(p_slug text, p_event uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); c record; manager boolean; wanted uuid; result jsonb;
BEGIN
  IF actor IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.community_resolve_slug', coalesce(p_slug, ''), true);
  SELECT tenant_id, id, status INTO c FROM public.communities WHERE slug = p_slug;
  IF NOT FOUND THEN PERFORM public.community_definer_reset(); RETURN NULL; END IF;
  PERFORM set_config('app.community_definer_tenant', c.tenant_id::text, true);
  PERFORM set_config('app.live_community', c.id::text, true);
  manager := public.community_live_can_manage(c.tenant_id, c.id);
  IF manager OR (c.status = 'published' AND public.community_can_read(c.tenant_id, c.id)) THEN
    SELECT e.cover_file_id INTO wanted FROM public.community_live_events e WHERE e.tenant_id = c.tenant_id AND e.community_id = c.id AND e.id = p_event
      AND (manager OR public.community_live_in_window(e.state, e.scheduled_start, e.ended_at, now()));
    IF wanted IS NOT NULL THEN
      PERFORM set_config('app.community_picture_public', c.id::text, true);
      SELECT jsonb_build_object('key', f.key, 'name', f.name, 'mime', f.mime) INTO result FROM public.community_picture_files f
        WHERE f.tenant_id = c.tenant_id AND f.community_id = c.id AND f.id = wanted AND f.status = 'ready' AND f.retired_at IS NULL;
    END IF;
  END IF;
  PERFORM public.community_definer_reset(); PERFORM set_config('app.live_community', '', true); RETURN result;
EXCEPTION WHEN OTHERS THEN
  PERFORM public.community_definer_reset(); PERFORM set_config('app.live_community', '', true); RAISE;
END $$;--> statement-breakpoint
-- With prayer requests switched off for a stream, none is taken.
DO $$
DECLARE definition text := pg_get_functiondef('public.community_live_prayer_submit(text,uuid,uuid,text,boolean,boolean,jsonb)'::regprocedure);
  anchor constant text := 'e.id = p_event AND e.state = ''live''';
BEGIN
  IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN RAISE EXCEPTION 'community_live_prayer_submit: expected one live check'; END IF;
  EXECUTE replace(definition, anchor, anchor || ' AND e.prayers_enabled');
END $$;--> statement-breakpoint
-- The control room also says how many new prayer requests wait: a number only, no text and no sender, so nothing is opened or audited.
DO $$
DECLARE definition text := pg_get_functiondef('public.community_live_control_room(text,uuid)'::regprocedure);
  anchor constant text := '''queues'',jsonb_build_object(''heldCount'',';
BEGIN
  IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN RAISE EXCEPTION 'community_live_control_room: expected one queues object'; END IF;
  EXECUTE replace(definition, anchor, '''queues'',jsonb_build_object(''prayerCount'',(SELECT count(*) FROM public.community_live_prayers p JOIN selected e ON (p.tenant_id,p.community_id,p.event_id)=(e.tenant_id,e.community_id,e.id) WHERE p.state=''new'' AND p.expires_at>stamp),''heldCount'',');
END $$;--> statement-breakpoint
-- A reminder is an event_notices row for a livestream instead of a calendar event: one per person for each start time.
ALTER TABLE "event_notices" ALTER COLUMN "event_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "event_notices" ADD COLUMN "live_event_id" uuid;--> statement-breakpoint
ALTER TABLE "event_notices" ADD COLUMN "live_starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "event_notices" ADD CONSTRAINT "event_notices_tenant_id_live_event_id_community_live_events_tenant_id_id_fk" FOREIGN KEY ("tenant_id","live_event_id") REFERENCES "public"."community_live_events"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_notices" ADD CONSTRAINT "event_notice_subject" CHECK (num_nonnulls("event_notices"."event_id", "event_notices"."live_event_id") = 1 and ("event_notices"."live_event_id" is null) = ("event_notices"."live_starts_at" is null));--> statement-breakpoint
CREATE UNIQUE INDEX "event_notice_live_once" ON "event_notices" USING btree ("recipient_user_id","live_event_id","live_starts_at") WHERE "event_notices"."live_event_id" is not null;--> statement-breakpoint
-- The caller's reminders in the named communities where they are an active member. Due ones are written first (from the chosen lead until the start),
-- then those still true are returned: a cancelled stream or one whose start moved drops out.
CREATE FUNCTION public.community_live_reminders(p_slugs text[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); wanted text; c record; result jsonb := '[]'::jsonb; mine jsonb;
BEGIN
  IF actor IS NULL THEN RETURN result; END IF;
  FOREACH wanted IN ARRAY coalesce(p_slugs, '{}'::text[]) LOOP
    PERFORM set_config('app.user_id', actor, true);
    PERFORM set_config('app.community_resolve_slug', coalesce(wanted, ''), true);
    SELECT tenant_id, id, status, slug INTO c FROM public.communities WHERE slug = wanted;
    CONTINUE WHEN NOT FOUND OR c.status <> 'published';
    PERFORM set_config('app.community_definer_tenant', c.tenant_id::text, true);
    PERFORM set_config('app.live_community', c.id::text, true);
    IF EXISTS (SELECT 1 FROM public.community_memberships m WHERE m.tenant_id = c.tenant_id AND m.community_id = c.id AND m.user_id = actor AND m.status = 'active')
       AND public.community_can_read(c.tenant_id, c.id) THEN
      PERFORM set_config('app.event_notice', c.tenant_id::text, true);
      INSERT INTO public.event_notices (tenant_id, recipient_user_id, live_event_id, live_starts_at, group_key)
        SELECT e.tenant_id, actor, e.id, e.scheduled_start, md5(e.id::text || e.scheduled_start::text)::uuid FROM public.community_live_events e
          WHERE e.tenant_id = c.tenant_id AND e.community_id = c.id AND e.state = 'scheduled' AND e.reminder_minutes IS NOT NULL
            AND now() >= e.scheduled_start - make_interval(mins => e.reminder_minutes) AND now() < e.scheduled_start
        ON CONFLICT DO NOTHING;
      SELECT coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'tenantId', n.tenant_id, 'slug', c.slug, 'eventId', e.id, 'title', e.title,
          'createdAt', n.created_at, 'readAt', n.read_at)), '[]'::jsonb) INTO mine
        FROM public.event_notices n JOIN public.community_live_events e ON e.tenant_id = n.tenant_id AND e.id = n.live_event_id
        WHERE n.tenant_id = c.tenant_id AND n.recipient_user_id = actor AND e.community_id = c.id
          AND e.scheduled_start = n.live_starts_at AND e.state IN ('scheduled', 'live');
      result := result || mine;
      PERFORM set_config('app.event_notice', '', true);
    END IF;
    PERFORM public.community_definer_reset(); PERFORM set_config('app.live_community', '', true);
  END LOOP;
  PERFORM public.community_definer_reset(); PERFORM set_config('app.live_community', '', true);
  PERFORM set_config('app.user_id', actor, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_live_options(text,uuid,uuid,boolean,integer), public.community_live_cover(text,uuid), public.community_live_reminders(text[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.community_live_options(text,uuid,uuid,boolean,integer), public.community_live_cover(text,uuid), public.community_live_reminders(text[]) TO harvest_app;
--> statement-breakpoint
-- The same people everywhere: owners, admins and a collaborator who manages Communities. It reads the grant as the function's owner, so it answers the
-- same whether or not the caller has a ministry set (the member-facing reads have none).
CREATE FUNCTION public.community_live_ministry_manager(p_tenant uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text:=coalesce(current_setting('app.tenant_id',true),''); allowed boolean;
BEGIN
 -- access_role reads a grant only with its ministry set: set it for this one question and put it back.
 PERFORM set_config('app.tenant_id',p_tenant::text,true);
 SELECT EXISTS (SELECT 1 FROM public.workspace_members w WHERE w.tenant_id=p_tenant AND w.user_id=nullif(current_setting('app.user_id',true),'')
  AND public.access_role(w.tenant_id,w.user_id,'communities',w.role_id) IN ('owner','admin')) INTO allowed;
 PERFORM set_config('app.tenant_id',coalesce(previous,''),true);
 RETURN allowed;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_live_ministry_manager(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.community_live_ministry_manager(uuid) TO harvest_app;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.community_live_can_manage(p_tenant uuid, p_community uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
 SELECT public.community_live_ministry_manager(p_tenant)
 OR EXISTS (SELECT 1 FROM public.community_memberships m WHERE m.tenant_id=p_tenant AND m.community_id=p_community AND m.user_id=nullif(current_setting('app.user_id',true),'') AND m.status='active' AND m.role IN ('owner','admin'))
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.community_live_manager_context(p_slug text, OUT o_tenant uuid, OUT o_community uuid) RETURNS record
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text:=nullif(current_setting('app.user_id',true),'');
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'live_access_denied' USING ERRCODE='42501'; END IF;
 PERFORM set_config('app.community_resolve_slug',coalesce(p_slug,''),true);
 SELECT c.tenant_id,c.id INTO o_tenant,o_community FROM public.communities c WHERE c.slug=p_slug;
 IF NOT FOUND THEN RAISE EXCEPTION 'live_not_found' USING ERRCODE='42501'; END IF;
 PERFORM set_config('app.community_definer_tenant',o_tenant::text,true);
 PERFORM set_config('app.live_community',o_community::text,true);
 -- Lock the effective authorization row so revocation cannot race a write.
 PERFORM 1 FROM public.workspace_members w WHERE w.tenant_id=o_tenant AND w.user_id=actor AND public.community_live_ministry_manager(o_tenant) FOR SHARE;
 IF FOUND THEN RETURN; END IF;
 PERFORM 1 FROM public.community_memberships m WHERE m.tenant_id=o_tenant AND m.community_id=o_community AND m.user_id=actor AND m.status='active' AND m.role IN ('owner','admin') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'live_access_denied' USING ERRCODE='42501'; END IF;
END $$;
