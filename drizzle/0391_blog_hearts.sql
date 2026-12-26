CREATE TABLE "blog_hearts" (
	"tenant_id" uuid NOT NULL,
	"post_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "blog_hearts_tenant_id_post_id_user_id_pk" PRIMARY KEY("tenant_id","post_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "blog_posts" ADD COLUMN "reactions" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "blog_hearts" ADD CONSTRAINT "blog_hearts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blog_hearts" ADD CONSTRAINT "blog_hearts_post_fk" FOREIGN KEY ("tenant_id","post_id") REFERENCES "public"."blog_posts"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "blog_hearts_user_idx" ON "blog_hearts" USING btree ("user_id");--> statement-breakpoint
GRANT UPDATE (reactions) ON public.blog_posts TO harvest_app;--> statement-breakpoint
ALTER TABLE public.blog_hearts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.blog_hearts FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.blog_hearts FROM PUBLIC, harvest_app;--> statement-breakpoint
-- The app reaches hearts only through blog_heart below, which sets this flag for the one ministry whose published article is being read.
DO $$
BEGIN
  EXECUTE format($p$CREATE POLICY blog_heart ON public.blog_hearts TO %I
    USING (tenant_id = nullif(current_setting('app.blog_heart', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.blog_heart', true), '')::uuid)$p$, current_user);
END $$;--> statement-breakpoint
-- The count of a published article's hearts and whether one is the reader's; with p_on, the signed-in person gives or takes back their own.
-- NULL for anything not published, and for an article whose reactions are off. Never says who else.
CREATE FUNCTION public.blog_heart(p_handle text, p_slug text, p_on boolean) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
-- The reader is read before the scope is cleared: the clearing empties the person's flag too.
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior jsonb := public.blog_scope_clear(); blog public.blog_settings; post public.blog_posts; result jsonb;
BEGIN
  blog := public.blog_scoped(p_handle);
  IF blog.tenant_id IS NOT NULL AND p_slug ~ '^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$' THEN
    SELECT * INTO post FROM public.blog_posts p WHERE p.tenant_id = blog.tenant_id AND p.slug = p_slug AND p.status = 'published' AND p.harvest_page AND p.reactions;
    IF FOUND THEN
      PERFORM set_config('app.blog_heart', post.tenant_id::text, true);
      IF p_on IS NOT NULL AND actor IS NOT NULL THEN
        IF p_on THEN INSERT INTO public.blog_hearts(tenant_id, post_id, user_id) VALUES (post.tenant_id, post.id, actor) ON CONFLICT DO NOTHING;
        ELSE DELETE FROM public.blog_hearts WHERE tenant_id = post.tenant_id AND post_id = post.id AND user_id = actor; END IF;
      END IF;
      SELECT jsonb_build_object('count', count(*), 'mine', coalesce(bool_or(h.user_id = actor), false)) INTO result
        FROM public.blog_hearts h WHERE h.tenant_id = post.tenant_id AND h.post_id = post.id;
      PERFORM set_config('app.blog_heart', '', true);
    END IF;
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.blog_heart(text, text, boolean) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.blog_heart(text, text, boolean) TO harvest_app;--> statement-breakpoint
-- A person's hearts are part of Download my data and go with their account.
DO $$
DECLARE definition text; patched text;
  live constant text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$;
BEGIN
  EXECUTE format($p$CREATE POLICY account_erase_own ON public.blog_hearts TO %I USING (user_id = nullif(current_setting('app.user_id', true), '') AND %s)$p$, current_user, live);
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.blog_hearts FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND user_id = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, $a$SELECT 'personalPins',$a$, $s$SELECT 'articleHearts', coalesce(jsonb_agg(jsonb_build_object('ministryId', h.tenant_id, 'articleId', h.post_id, 'at', h.created_at)), '[]') FROM public.blog_hearts h WHERE h.user_id = actor
    UNION ALL SELECT 'personalPins',$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing heart export anchor'; END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $s$DELETE FROM public.blog_hearts WHERE user_id = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing heart deletion anchor'; END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
SELECT public.account_guard_table('public.blog_hearts', 'user_id');--> statement-breakpoint
-- The policy above reads app.blog_heart, so every scope reset that clears the definer flags clears it too.
DO $reset$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.access_target') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_catalog.pg_get_functiondef(signature::regprocedure);
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
      RAISE EXCEPTION 'expected one access_target anchor in %', signature;
    END IF;
    EXECUTE pg_catalog.replace(definition, anchor, anchor || quote_literal('app.blog_heart') || ',');
  END LOOP;
END
$reset$;
