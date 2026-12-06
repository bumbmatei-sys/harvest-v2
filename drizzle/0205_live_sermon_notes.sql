CREATE TABLE "community_live_notes" (
	"tenant_id" uuid NOT NULL,
	"community_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"doc_id" uuid,
	"snapshot" jsonb,
	"published_at" timestamp with time zone,
	CONSTRAINT "community_live_notes_tenant_id_community_id_event_id_pk" PRIMARY KEY("tenant_id","community_id","event_id"),
	CONSTRAINT "community_live_notes_snapshot" CHECK (("community_live_notes"."snapshot" is null and "community_live_notes"."published_at" is null)
    or ("community_live_notes"."published_at" is not null and "community_live_notes"."snapshot" is not null and jsonb_typeof("community_live_notes"."snapshot") = 'object'
      and pg_column_size("community_live_notes"."snapshot") <= 134217728))
);
--> statement-breakpoint
ALTER TABLE "community_live_notes" ADD CONSTRAINT "community_live_notes_doc_id_docs_id_fk" FOREIGN KEY ("doc_id") REFERENCES "public"."docs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_live_notes" ADD CONSTRAINT "community_live_notes_event_fk" FOREIGN KEY ("tenant_id","community_id","event_id") REFERENCES "public"."community_live_events"("tenant_id","community_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_live_notes_doc" ON "community_live_notes" USING btree ("doc_id");
--> statement-breakpoint
-- Clear this policy scope at the existing owner-definer entry points.
DO $$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.retention_jobs') || ',';
  addition constant text := quote_literal('app.live_notes_doc') || ',';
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
ALTER TABLE public.community_live_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_live_notes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_live_notes FROM PUBLIC, harvest_app;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname='harvest_worker') THEN
    REVOKE ALL ON public.community_live_notes FROM harvest_worker;
  END IF;
  EXECUTE format($p$CREATE POLICY live_notes_scope ON public.community_live_notes TO %I
    USING (tenant_id = nullif(current_setting('app.community_definer_tenant',true),'')::uuid
      AND community_id = nullif(current_setting('app.live_community',true),'')::uuid)
    WITH CHECK (tenant_id = nullif(current_setting('app.community_definer_tenant',true),'')::uuid
      AND community_id = nullif(current_setting('app.live_community',true),'')::uuid)$p$, current_user);
  -- A whole-document right is required to publish all pages. A page-only grant never qualifies.
  EXECUTE format($p$CREATE POLICY live_notes_source ON public.docs FOR SELECT TO %I
    USING (id = nullif(current_setting('app.live_notes_doc',true),'')::uuid
      AND tenant_id = nullif(current_setting('app.community_definer_tenant',true),'')::uuid
      AND kind='document' AND deleted_at IS NULL
      AND EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id=docs.tenant_id
        AND m.user_id=nullif(current_setting('app.user_id',true),'')
        AND public.docs_rank(public.access_role(m.tenant_id,m.user_id,'office',m.role_id),docs.owner_id=m.user_id,
          docs.visibility,docs.ministry_access,
          (SELECT s.role FROM public.doc_shares s WHERE s.tenant_id=docs.tenant_id AND s.doc_id=docs.id AND s.user_id=m.user_id))>=1))$p$, current_user);
  EXECUTE format($p$CREATE POLICY live_notes_source_share ON public.doc_shares FOR SELECT TO %I
    USING (doc_id = nullif(current_setting('app.live_notes_doc',true),'')::uuid
      AND tenant_id = nullif(current_setting('app.community_definer_tenant',true),'')::uuid
      AND user_id = nullif(current_setting('app.user_id',true),''))$p$, current_user);
  EXECUTE format($p$CREATE POLICY live_notes_source_page ON public.doc_pages FOR SELECT TO %I
    USING (doc_id = nullif(current_setting('app.live_notes_doc',true),'')::uuid
      AND tenant_id = nullif(current_setting('app.community_definer_tenant',true),'')::uuid
      AND archived_at IS NULL AND EXISTS (SELECT FROM public.docs d WHERE d.id=doc_pages.doc_id AND d.tenant_id=doc_pages.tenant_id))$p$, current_user);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.community_live_notes_done(p_result jsonb,p_tenant text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  PERFORM set_config('app.live_notes_doc','',true);
  PERFORM set_config('app.tenant_id',coalesce(p_tenant,''),true);
  RETURN public.community_live_comment_done(p_result);
END $$;
REVOKE ALL ON FUNCTION public.community_live_notes_done(jsonb,text) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.community_live_notes_operate(p_slug text,p_event uuid,p_action text,p_doc uuid,p_page integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),''); ctx record;
  prior_tenant text := current_setting('app.tenant_id',true);
  scope_tenant uuid; scope_community uuid; selected uuid; published timestamptz; copy jsonb;
  page_copy jsonb; page_index jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.live_notes_doc','',true);
  IF p_action='read' THEN
    SELECT * INTO ctx FROM public.community_live_comment_context(p_slug,false);
    IF ctx.tenant IS NULL OR NOT public.community_user_can_read(ctx.tenant,ctx.community,actor) THEN
      RETURN public.community_live_notes_done(NULL,prior_tenant);
    END IF;
    -- Members read the page index plus one page, so each response is bounded by the per-page content limit.
    SELECT n.published_at,n.snapshot INTO published,copy
      FROM public.community_live_notes n JOIN public.community_live_events e
        ON (e.tenant_id,e.community_id,e.id)=(n.tenant_id,n.community_id,n.event_id)
      WHERE n.tenant_id=ctx.tenant AND n.community_id=ctx.community AND n.event_id=p_event
        AND n.published_at IS NOT NULL AND public.community_live_in_window(e.state,e.scheduled_start,e.ended_at,now());
    IF copy IS NULL THEN RETURN public.community_live_notes_done(NULL,prior_tenant); END IF;
    SELECT x INTO page_copy FROM jsonb_array_elements(copy->'pages') x
      WHERE p_page IS NULL OR (x->>'id')::bigint=p_page ORDER BY (x->>'id')::bigint LIMIT 1;
    IF p_page IS NOT NULL AND page_copy IS NULL THEN RETURN public.community_live_notes_done(NULL,prior_tenant); END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',x->'id','parentId',x->'parentId','position',x->'position',
        'title',x->'title','subtitle',x->'subtitle') ORDER BY (x->>'id')::bigint),'[]'::jsonb)
      INTO page_index FROM jsonb_array_elements(copy->'pages') x;
    RETURN public.community_live_notes_done(jsonb_build_object('publishedAt',published,
      'document',jsonb_build_object('title',copy->'title','pages',page_index),'page',page_copy),prior_tenant);
  END IF;

  IF p_action IS NULL OR p_action NOT IN ('select','config','publish','unpublish') THEN
    RETURN public.community_live_notes_done(NULL,prior_tenant);
  END IF;
  SELECT * INTO ctx FROM public.community_live_manager_context(p_slug);
  scope_tenant := ctx.o_tenant;
  scope_community := ctx.o_community;
  -- The event lock serializes selecting, publishing and unpublishing, including when no notes row exists.
  PERFORM 1 FROM public.community_live_events e WHERE e.tenant_id=scope_tenant AND e.community_id=scope_community AND e.id=p_event FOR UPDATE;
  IF NOT FOUND THEN RETURN public.community_live_notes_done(NULL,prior_tenant); END IF;

  SELECT doc_id,published_at INTO selected,published FROM public.community_live_notes
    WHERE tenant_id=scope_tenant AND community_id=scope_community AND event_id=p_event;
  IF p_action='select' THEN selected := p_doc; END IF;
  IF p_action IN ('select','publish','config') THEN
    PERFORM set_config('app.tenant_id',scope_tenant::text,true);
    PERFORM set_config('app.live_notes_doc',coalesce(selected::text,''),true);
    IF selected IS NOT NULL AND NOT EXISTS (SELECT FROM public.docs d WHERE d.tenant_id=scope_tenant AND d.id=selected) THEN
      IF p_action<>'config' THEN RETURN public.community_live_notes_done(NULL,prior_tenant); END IF;
      selected := NULL;
    END IF;
  END IF;
  IF p_action='config' THEN
    RETURN public.community_live_notes_done(jsonb_build_object('docId',selected,'publishedAt',published),prior_tenant);
  END IF;

  IF p_action='select' THEN
    INSERT INTO public.community_live_notes(tenant_id,community_id,event_id,doc_id)
      VALUES(scope_tenant,scope_community,p_event,selected)
      ON CONFLICT (tenant_id,community_id,event_id) DO UPDATE SET doc_id=excluded.doc_id;
  ELSIF p_action='unpublish' THEN
    UPDATE public.community_live_notes SET snapshot=NULL,published_at=NULL
      WHERE tenant_id=scope_tenant AND community_id=scope_community AND event_id=p_event;
    published := NULL;
  ELSE
    WITH pages AS (
      SELECT p.*,row_number() OVER (ORDER BY p.parent_id NULLS FIRST,p.position,p.id) AS snapshot_id
      FROM public.doc_pages p WHERE p.tenant_id=scope_tenant AND p.doc_id=selected AND p.archived_at IS NULL
    )
    SELECT jsonb_build_object('title',d.title,'pages',coalesce((
      SELECT jsonb_agg(jsonb_build_object('id',p.snapshot_id,'parentId',parent.snapshot_id,
        'position',p.position,'title',p.title,'subtitle',p.subtitle,'content',p.content,
        'style',p.style,'schemaVersion',p.schema_version) ORDER BY p.snapshot_id)
      FROM pages p LEFT JOIN pages parent ON parent.id=p.parent_id
    ),'[]'::jsonb)) INTO copy FROM public.docs d WHERE d.tenant_id=scope_tenant AND d.id=selected;
    IF copy IS NULL THEN RETURN public.community_live_notes_done(NULL,prior_tenant); END IF;
    UPDATE public.community_live_notes SET snapshot=copy,published_at=clock_timestamp()
      WHERE tenant_id=scope_tenant AND community_id=scope_community AND event_id=p_event RETURNING published_at INTO published;
  END IF;
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,target_id,metadata)
    VALUES(scope_tenant,actor,'community.live.notes.update',p_event::text,jsonb_build_object('decision',p_action));
  RETURN public.community_live_notes_done(jsonb_build_object('publishedAt',published),prior_tenant);
EXCEPTION WHEN insufficient_privilege THEN
  RETURN public.community_live_notes_done(NULL,prior_tenant);
END $$;
REVOKE ALL ON FUNCTION public.community_live_notes_operate(text,uuid,text,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_live_notes_operate(text,uuid,text,uuid,integer) TO harvest_app;
