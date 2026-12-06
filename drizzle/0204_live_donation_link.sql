CREATE TABLE "community_live_donation_links" (
	"tenant_id" uuid NOT NULL,
	"community_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"url" text NOT NULL,
	CONSTRAINT "community_live_donation_links_tenant_id_community_id_event_id_pk" PRIMARY KEY("tenant_id","community_id","event_id"),
	CONSTRAINT "community_live_donation_https" CHECK (length("community_live_donation_links"."url") between 9 and 2048
    and "community_live_donation_links"."url" ~ '^https://[^/?#@[:space:]]+([/?#]|$)' and "community_live_donation_links"."url" !~ '[[:space:]]' and strpos("community_live_donation_links"."url",chr(92)) = 0)
);
--> statement-breakpoint
ALTER TABLE "community_live_donation_links" ADD CONSTRAINT "community_live_donation_event_fk" FOREIGN KEY ("tenant_id","community_id","event_id") REFERENCES "public"."community_live_events"("tenant_id","community_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE public.community_live_donation_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_live_donation_links FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_live_donation_links FROM PUBLIC, harvest_app;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'harvest_worker') THEN
    REVOKE ALL ON public.community_live_donation_links FROM harvest_worker;
  END IF;
  EXECUTE format($p$CREATE POLICY live_donation_scope ON public.community_live_donation_links TO %I
    USING (tenant_id = nullif(current_setting('app.community_definer_tenant',true),'')::uuid
      AND community_id = nullif(current_setting('app.live_community',true),'')::uuid)
    WITH CHECK (tenant_id = nullif(current_setting('app.community_definer_tenant',true),'')::uuid
      AND community_id = nullif(current_setting('app.live_community',true),'')::uuid)$p$, current_user);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.community_live_donation_link(p_slug text, p_event uuid, p_write boolean, p_url text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE ctx record; actor text := nullif(current_setting('app.user_id',true),''); result_url text;
BEGIN
  PERFORM public.community_definer_reset();
  SELECT * INTO ctx FROM public.community_live_manager_context(p_slug);
  PERFORM 1 FROM public.community_live_events e WHERE e.tenant_id=ctx.o_tenant AND e.community_id=ctx.o_community
    AND e.id=p_event FOR UPDATE;
  IF NOT FOUND THEN RETURN public.community_live_comment_done(NULL); END IF;

  IF p_write THEN
    IF p_url IS NULL THEN
      DELETE FROM public.community_live_donation_links WHERE tenant_id=ctx.o_tenant AND community_id=ctx.o_community AND event_id=p_event;
    ELSE
      INSERT INTO public.community_live_donation_links(tenant_id,community_id,event_id,url)
        VALUES(ctx.o_tenant,ctx.o_community,p_event,p_url)
        ON CONFLICT (tenant_id,community_id,event_id) DO UPDATE SET url=excluded.url;
    END IF;
    INSERT INTO public.audit_logs(tenant_id,actor_id,action,target_id)
      VALUES(ctx.o_tenant,actor,'community.live.donation_link.update',p_event::text);
  END IF;
  SELECT l.url INTO result_url FROM public.community_live_donation_links l
    WHERE l.tenant_id=ctx.o_tenant AND l.community_id=ctx.o_community AND l.event_id=p_event;
  RETURN public.community_live_comment_done(jsonb_build_object('url',result_url));
EXCEPTION WHEN insufficient_privilege THEN
  RETURN public.community_live_comment_done(NULL);
END $$;
REVOKE ALL ON FUNCTION public.community_live_donation_link(text,uuid,boolean,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_live_donation_link(text,uuid,boolean,text) TO harvest_app;
--> statement-breakpoint
DO $$
DECLARE definition text := pg_get_functiondef('public.community_live_list(text,uuid)'::regprocedure);
  anchor constant text := 'public.community_live_projection(e::public.community_live_events)';
  projection constant text := $projection$public.community_live_projection(e::public.community_live_events) ||
    coalesce((SELECT jsonb_build_object('donation_link', d.url) FROM public.community_live_donation_links d
      WHERE d.tenant_id=e.tenant_id AND d.community_id=e.community_id AND d.event_id=e.id
        AND e.state='live' AND public.community_live_in_window(e.state,e.scheduled_start,e.ended_at,now())
        AND c.status='published' AND public.community_can_read(c.tenant_id,c.id)), '{}'::jsonb)$projection$;
BEGIN
  IF length(definition) - length(replace(definition,anchor,'')) <> length(anchor) THEN
    RAISE EXCEPTION 'community_live_list: expected one event projection';
  END IF;
  EXECUTE replace(definition,anchor,projection);
END $$;
