CREATE TABLE "community_live_prayers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"community_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"author_id" text NOT NULL,
	"envelope" jsonb NOT NULL,
	"identity" text NOT NULL,
	"wall_opt_in" boolean NOT NULL,
	"on_wall" boolean DEFAULT false NOT NULL,
	"state" text DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "community_live_prayer_identity" CHECK ("community_live_prayers"."identity" in ('named','anonymous')),
	CONSTRAINT "community_live_prayer_state" CHECK ("community_live_prayers"."state" in ('new','in_prayer','closed')),
	CONSTRAINT "community_live_prayer_wall" CHECK (not "community_live_prayers"."on_wall" or ("community_live_prayers"."wall_opt_in" and "community_live_prayers"."state" <> 'closed'))
);
--> statement-breakpoint
ALTER TABLE "community_live_prayers" ADD CONSTRAINT "community_live_prayers_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_live_prayers" ADD CONSTRAINT "community_live_prayer_event_fk" FOREIGN KEY ("tenant_id","community_id","event_id") REFERENCES "public"."community_live_events"("tenant_id","community_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_live_prayer_queue" ON "community_live_prayers" USING btree ("tenant_id","community_id","event_id","id");--> statement-breakpoint
CREATE INDEX "community_live_prayer_expiry" ON "community_live_prayers" USING btree ("expires_at","id");--> statement-breakpoint
CREATE INDEX "community_live_prayer_author" ON "community_live_prayers" USING btree ("author_id","community_id","created_at");
--> statement-breakpoint
ALTER TABLE public.community_live_prayers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_live_prayers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_live_prayers FROM PUBLIC, harvest_app;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'harvest_worker') THEN
    REVOKE ALL ON public.community_live_prayers FROM harvest_worker;
  END IF;
  EXECUTE format($p$CREATE POLICY live_prayer_scope ON public.community_live_prayers TO %I
    USING (tenant_id = nullif(current_setting('app.community_definer_tenant',true),'')::uuid
      AND community_id = nullif(current_setting('app.live_community',true),'')::uuid)
    WITH CHECK (tenant_id = nullif(current_setting('app.community_definer_tenant',true),'')::uuid
      AND community_id = nullif(current_setting('app.live_community',true),'')::uuid)$p$, current_user);
  EXECUTE format($p$CREATE POLICY live_prayer_erasure ON public.community_live_prayers TO %I
    USING (author_id = nullif(current_setting('app.user_id',true),'') AND public.account_erase_active())
    WITH CHECK (false)$p$, current_user);
  EXECUTE format($p$CREATE POLICY live_prayer_retention ON public.community_live_prayers TO %I
    USING (current_setting('app.retention_jobs',true) = 'on' AND expires_at <= now())
    WITH CHECK (false)$p$, current_user);
END $$;
CREATE TRIGGER community_live_prayers_rate_guard BEFORE INSERT ON public.community_live_prayers
  FOR EACH ROW EXECUTE FUNCTION public.community_write_rate_guard('author_id', '10');
--> statement-breakpoint
CREATE FUNCTION public.community_live_prayer_submit(p_slug text, p_event uuid, p_id uuid, p_identity text,
  p_consent boolean, p_opt_in boolean, p_envelope jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),''); ctx record;
  stamp timestamptz := clock_timestamp();
  retention_window constant interval := interval '2160 hours';
BEGIN
  -- Serialize submit against account erasure before locking the membership.
  PERFORM 1 FROM public.users u WHERE u.id = actor FOR SHARE;
  IF NOT FOUND THEN RETURN public.community_live_comment_done('{"outcome":"not_found"}'); END IF;
  SELECT * INTO ctx FROM public.community_live_comment_context(p_slug,true);
  IF ctx.tenant IS NULL OR ctx.member_role IS NULL OR ctx.muted
      OR NOT public.community_user_can_read(ctx.tenant,ctx.community,actor) THEN
    RETURN public.community_live_comment_done('{"outcome":"not_found"}');
  END IF;
  PERFORM 1 FROM public.community_live_events e
    WHERE e.tenant_id = ctx.tenant AND e.community_id = ctx.community AND e.id = p_event AND e.state = 'live'
      AND public.community_live_in_window(e.state,e.scheduled_start,e.ended_at,stamp) FOR SHARE;
  IF NOT FOUND THEN RETURN public.community_live_comment_done('{"outcome":"not_found"}'); END IF;
  IF p_id IS NULL OR p_identity IS NULL OR p_identity NOT IN ('named','anonymous')
      OR p_consent IS DISTINCT FROM true OR p_opt_in IS NULL OR p_envelope IS NULL
      OR jsonb_typeof(p_envelope) <> 'object' OR octet_length(p_envelope::text) > 10000
      OR p_envelope->>'version' IS DISTINCT FROM '3'
      OR p_envelope->>'binding' IS DISTINCT FROM 'live-prayer:' || p_event::text || ':' || p_id::text
      OR coalesce(p_envelope->>'ciphertext','') !~ '^[A-Za-z0-9+/]+={0,2}$'
      OR p_envelope - ARRAY['version','keyVersion','binding','iv','ciphertext','wrapIv','wrappedKey'] <> '{}'::jsonb
  THEN RETURN public.community_live_comment_done('{"outcome":"invalid"}'); END IF;
  INSERT INTO public.community_live_prayers
    (id,tenant_id,community_id,event_id,author_id,envelope,identity,wall_opt_in,created_at,expires_at)
  VALUES (p_id,ctx.tenant,ctx.community,p_event,actor,p_envelope,p_identity,p_opt_in,stamp,stamp+retention_window);
  RETURN public.community_live_comment_done(jsonb_build_object('outcome','ok','id',p_id));
END $$;
--> statement-breakpoint
CREATE FUNCTION public.community_live_prayer_read(p_slug text, p_event uuid, p_after uuid, p_staff boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),''); ctx record; e public.community_live_events%ROWTYPE;
  result jsonb; stamp timestamptz := clock_timestamp();
BEGIN
  SELECT * INTO ctx FROM public.community_live_comment_context(p_slug,true);
  IF ctx.tenant IS NULL OR p_staff IS NULL OR (p_staff AND NOT public.community_chat_can(ctx.role,'chat:moderate')) THEN
    RETURN public.community_live_comment_done('{"outcome":"not_found"}');
  END IF;
  SELECT * INTO e FROM public.community_live_events
    WHERE tenant_id=ctx.tenant AND community_id=ctx.community AND id=p_event;
  IF NOT FOUND OR e.state IN ('draft','cancelled') OR (NOT p_staff
      AND (NOT public.community_user_can_read(ctx.tenant,ctx.community,actor)
        OR NOT public.community_live_in_window(e.state,e.scheduled_start,e.ended_at,stamp))) THEN
    RETURN public.community_live_comment_done('{"outcome":"not_found"}');
  END IF;
  WITH candidates AS MATERIALIZED (
    SELECT * FROM public.community_live_prayers p
    WHERE p.tenant_id=ctx.tenant AND p.community_id=ctx.community AND p.event_id=p_event
      AND p.expires_at > stamp AND (p_after IS NULL OR p.id > p_after)
      AND ((p_staff AND p.state <> 'closed') OR (NOT p_staff AND p.on_wall))
    ORDER BY p.id LIMIT 51
  ), page AS MATERIALIZED (SELECT * FROM candidates ORDER BY id LIMIT 50)
  SELECT jsonb_build_object('outcome','ok','requests',coalesce(jsonb_agg(
    jsonb_build_object('id',p.id,'envelope',p.envelope) ||
    CASE WHEN p_staff THEN jsonb_build_object('authorId',p.author_id,'identity',p.identity,
      'state',p.state,'wallOptIn',p.wall_opt_in,'onWall',p.on_wall,'createdAt',p.created_at)
    ELSE jsonb_build_object('displayName', CASE WHEN p.identity='named' THEN
      (SELECT nullif(u.name,'') FROM public.users u WHERE u.id=p.author_id) ELSE NULL END)
    END ORDER BY p.id),'[]'::jsonb),
    'nextCursor',CASE WHEN (SELECT count(*) FROM candidates)>50 THEN max(p.id::text) END)
    INTO result FROM page p;
  IF p_staff THEN
    INSERT INTO public.audit_logs(tenant_id,actor_id,action,target_id)
      SELECT ctx.tenant,actor,'community.live.prayer.review_read',entry->>'id'
      FROM jsonb_array_elements(result->'requests') AS entries(entry);
  END IF;
  RETURN public.community_live_comment_done(result);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.community_live_prayer_decide(p_slug text, p_event uuid, p_id uuid, p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),''); ctx record; prayer public.community_live_prayers%ROWTYPE;
BEGIN
  SELECT * INTO ctx FROM public.community_live_comment_context(p_slug,true);
  IF ctx.tenant IS NULL OR NOT public.community_chat_can(ctx.role,'chat:moderate') THEN
    RETURN public.community_live_comment_done('{"outcome":"not_found"}');
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('pray','archive','publish','unpublish') THEN
    RETURN public.community_live_comment_done('{"outcome":"invalid"}');
  END IF;
  IF NOT public.community_live_poll_charge('prayer-write:' || ctx.community::text || ':' || actor,30,
      (extract(epoch FROM clock_timestamp())*1000)::bigint) THEN
    RETURN public.community_live_comment_done('{"outcome":"rate_limited"}');
  END IF;
  SELECT * INTO prayer FROM public.community_live_prayers p WHERE p.tenant_id=ctx.tenant
    AND p.community_id=ctx.community AND p.event_id=p_event AND p.id=p_id AND p.expires_at>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN public.community_live_comment_done('{"outcome":"not_found"}'); END IF;
  IF (prayer.state='closed' AND p_action<>'archive') OR (p_action='publish' AND NOT prayer.wall_opt_in) THEN
    RETURN public.community_live_comment_done('{"outcome":"conflict"}');
  END IF;
  UPDATE public.community_live_prayers SET
    state=CASE p_action WHEN 'pray' THEN 'in_prayer' WHEN 'archive' THEN 'closed' ELSE prayer.state END,
    on_wall=CASE WHEN p_action='publish' THEN true WHEN p_action IN ('archive','unpublish') THEN false ELSE prayer.on_wall END
    WHERE id=prayer.id RETURNING * INTO prayer;
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,target_id,metadata)
    VALUES(ctx.tenant,actor,'community.live.prayer.decide',prayer.id::text,jsonb_build_object('decision',p_action));
  RETURN public.community_live_comment_done(jsonb_build_object('outcome','ok','id',prayer.id,'state',prayer.state,'onWall',prayer.on_wall));
END $$;
REVOKE ALL ON FUNCTION public.community_live_prayer_submit(text,uuid,uuid,text,boolean,boolean,jsonb),
  public.community_live_prayer_read(text,uuid,uuid,boolean),
  public.community_live_prayer_decide(text,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_live_prayer_submit(text,uuid,uuid,text,boolean,boolean,jsonb),
  public.community_live_prayer_read(text,uuid,uuid,boolean),
  public.community_live_prayer_decide(text,uuid,uuid,text) TO harvest_app;
--> statement-breakpoint
DO $$
DECLARE def text; anchor text;
BEGIN
  def := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  anchor := '  DELETE FROM public.community_memberships WHERE user_id = actor;';
  IF length(def) - length(replace(def,anchor,'')) <> length(anchor) THEN
    RAISE EXCEPTION 'account_delete: expected one community erasure anchor';
  END IF;
  EXECUTE replace(def,anchor,'  DELETE FROM public.community_live_prayers WHERE author_id = actor;' || E'\n' || anchor);

  def := pg_get_functiondef('public.retention_rule_batch(text,integer)'::regprocedure);
  anchor := '  WHEN ''retention_run_logs'' THEN';
  IF length(def) - length(replace(def,anchor,'')) <> length(anchor) THEN
    RAISE EXCEPTION 'retention_rule_batch: expected one rule anchor';
  END IF;
  EXECUTE replace(def,anchor,$rule$  WHEN 'community_live_prayers' THEN
    WITH candidates AS (
      SELECT id FROM public.community_live_prayers WHERE expires_at <= now()
      ORDER BY expires_at,id LIMIT p_limit FOR UPDATE SKIP LOCKED
    )
    DELETE FROM public.community_live_prayers p USING candidates c WHERE p.id=c.id;
    GET DIAGNOSTICS deleted = ROW_COUNT;
$rule$ || anchor);
  PERFORM set_config('app.retention_jobs','on',true);
  INSERT INTO public.retention_rule_status(rule,interval_hours) VALUES ('community_live_prayers',24);
  PERFORM set_config('app.retention_jobs','',true);
END $$;
