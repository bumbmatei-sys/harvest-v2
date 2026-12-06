CREATE TABLE "community_event_replays" (
	"tenant_id" uuid NOT NULL,
	"community_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"url" text NOT NULL,
	"recap" text NOT NULL,
	CONSTRAINT "community_event_replays_tenant_id_event_id_community_id_pk" PRIMARY KEY("tenant_id","event_id","community_id"),
	CONSTRAINT "community_event_replay_url" CHECK (length("community_event_replays"."url") between 9 and 2048 and "community_event_replays"."url" ~ '^https://[^/?#@[:space:]]+([/?#]|$)'
    and "community_event_replays"."url" !~ '[[:space:]]' and strpos("community_event_replays"."url",chr(92))=0),
	CONSTRAINT "community_event_replay_recap" CHECK (length(btrim("community_event_replays"."recap")) between 1 and 1000)
);
--> statement-breakpoint
CREATE TABLE "community_view_presence" (
	"tenant_id" uuid NOT NULL,
	"community_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "community_view_presence_tenant_id_community_id_user_id_pk" PRIMARY KEY("tenant_id","community_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "community_event_replays" ADD CONSTRAINT "community_event_replay_placement_fk" FOREIGN KEY ("tenant_id","event_id","community_id") REFERENCES "public"."community_event_links"("tenant_id","event_id","community_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_view_presence" ADD CONSTRAINT "community_view_presence_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_view_presence" ADD CONSTRAINT "community_view_presence_membership_fk" FOREIGN KEY ("tenant_id","community_id","user_id") REFERENCES "public"."community_memberships"("tenant_id","community_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_view_presence_expiry" ON "community_view_presence" USING btree ("tenant_id","community_id","expires_at");
--> statement-breakpoint
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['community_view_presence','community_event_replays'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, harvest_app',tab);
    IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname='harvest_worker') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM harvest_worker',tab);
    END IF;
    EXECUTE format($p$CREATE POLICY extras_scope ON public.%I TO %I
      USING (tenant_id=nullif(current_setting('app.community_definer_tenant',true),'')::uuid
        AND community_id=nullif(current_setting('app.live_community',true),'')::uuid)
      WITH CHECK (tenant_id=nullif(current_setting('app.community_definer_tenant',true),'')::uuid
        AND community_id=nullif(current_setting('app.live_community',true),'')::uuid)$p$,tab,current_user);
  END LOOP;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.community_extras_operate(p_slug text,p_action text,p_event uuid,p_url text,p_recap text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),''); ctx record; answer jsonb;
  placed uuid; stamp timestamptz := clock_timestamp(); viewer_count integer;
  presence_lifetime constant interval := interval '90 seconds';
  minimum_exact_count constant integer := 5;
  previous_events_tenant text := current_setting('app.events_tenant',true);
BEGIN
  SELECT * INTO ctx FROM public.community_live_comment_context(p_slug,p_action IN ('heartbeat','save_replay'));
  IF ctx.tenant IS NULL OR p_action IS NULL OR p_action NOT IN ('presence','heartbeat','answers','read_replay','save_replay') THEN
    RETURN public.community_live_comment_done(NULL);
  END IF;

  IF p_action IN ('presence','heartbeat','answers') THEN
    IF ctx.member_role IS NULL OR NOT public.community_user_can_read(ctx.tenant,ctx.community,actor) THEN
      RETURN public.community_live_comment_done(NULL);
    END IF;
    IF p_action='answers' THEN
      SELECT jsonb_build_object('answers',coalesce(m.join_answers,'{}'::jsonb)) INTO answer
        FROM public.community_memberships m WHERE m.tenant_id=ctx.tenant AND m.community_id=ctx.community
          AND m.user_id=actor AND m.status='active';
      RETURN public.community_live_comment_done(answer);
    END IF;
    IF p_action='heartbeat' THEN
      IF NOT public.community_live_poll_charge('presence:' || ctx.community::text || ':' || actor,12,
          (extract(epoch FROM stamp)*1000)::bigint) THEN RAISE EXCEPTION 'community_rate_limited' USING ERRCODE='P0429'; END IF;
      WITH expired AS (
        SELECT p.user_id FROM public.community_view_presence p
          WHERE p.tenant_id=ctx.tenant AND p.community_id=ctx.community AND p.expires_at<=stamp
          ORDER BY p.expires_at LIMIT 250 FOR UPDATE SKIP LOCKED
      )
      DELETE FROM public.community_view_presence p USING expired x
        WHERE p.tenant_id=ctx.tenant AND p.community_id=ctx.community AND p.user_id=x.user_id;
      INSERT INTO public.community_view_presence(tenant_id,community_id,user_id,expires_at)
        VALUES(ctx.tenant,ctx.community,actor,stamp+presence_lifetime)
        ON CONFLICT (tenant_id,community_id,user_id) DO UPDATE
        SET expires_at=greatest(community_view_presence.expires_at,excluded.expires_at);
    END IF;
    SELECT count(*)::int INTO viewer_count FROM public.community_view_presence p
      WHERE p.tenant_id=ctx.tenant AND p.community_id=ctx.community AND p.expires_at>stamp
        AND public.community_user_can_read(p.tenant_id,p.community_id,p.user_id);
    RETURN public.community_live_comment_done(jsonb_build_object(
      'count',CASE WHEN viewer_count=0 OR viewer_count>=minimum_exact_count THEN viewer_count END,
      'few',viewer_count>0 AND viewer_count<minimum_exact_count));
  END IF;

  IF p_action='save_replay' AND NOT public.community_chat_can(ctx.role,'chat:moderate') THEN
    RETURN public.community_live_comment_done(NULL);
  END IF;
  PERFORM set_config('app.events_tenant',ctx.tenant::text,true);
  SELECT l.id INTO placed FROM public.community_event_links l JOIN public.events e
    ON (e.tenant_id,e.id)=(l.tenant_id,l.event_id)
    WHERE l.tenant_id=ctx.tenant AND l.community_id=ctx.community AND l.event_id=p_event
      AND e.status='published' AND e.ends_at<=stamp FOR SHARE OF l,e;
  IF placed IS NOT NULL AND p_action='read_replay' AND NOT EXISTS (
    SELECT FROM jsonb_object_keys(public.events_sources(ctx.tenant,p_event,actor,stamp)) AS keys(key)
      WHERE starts_with(keys.key,placed::text || ':')
  ) THEN placed := NULL; END IF;
  IF placed IS NULL THEN
    PERFORM set_config('app.events_tenant',coalesce(previous_events_tenant,''),true);
    RETURN public.community_live_comment_done(NULL);
  END IF;
  IF p_action='save_replay' THEN
    IF NOT public.community_live_poll_charge('replay:' || ctx.community::text || ':' || actor,12,
        (extract(epoch FROM stamp)*1000)::bigint) THEN RAISE EXCEPTION 'community_rate_limited' USING ERRCODE='P0429'; END IF;
    IF p_url IS NULL THEN
      DELETE FROM public.community_event_replays WHERE tenant_id=ctx.tenant AND community_id=ctx.community AND event_id=p_event;
    ELSE
      INSERT INTO public.community_event_replays(tenant_id,community_id,event_id,url,recap)
        VALUES(ctx.tenant,ctx.community,p_event,p_url,p_recap)
        ON CONFLICT (tenant_id,event_id,community_id) DO UPDATE SET url=excluded.url,recap=excluded.recap;
    END IF;
    INSERT INTO public.audit_logs(tenant_id,actor_id,action,target_id)
      VALUES(ctx.tenant,actor,'community.events.replay.update',p_event::text);
  END IF;
  SELECT jsonb_build_object('url',r.url,'recap',r.recap) INTO answer FROM public.community_event_replays r
    WHERE r.tenant_id=ctx.tenant AND r.community_id=ctx.community AND r.event_id=p_event;
  PERFORM set_config('app.events_tenant',coalesce(previous_events_tenant,''),true);
  RETURN public.community_live_comment_done(jsonb_build_object('replay',answer));
END $$;
REVOKE ALL ON FUNCTION public.community_extras_operate(text,text,uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_extras_operate(text,text,uuid,text,text) TO harvest_app;
