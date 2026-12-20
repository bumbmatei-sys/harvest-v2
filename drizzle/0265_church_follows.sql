CREATE TABLE "church_follows" (
	"user_id" text NOT NULL,
	"tenant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "church_follows_user_id_tenant_id_pk" PRIMARY KEY("user_id","tenant_id")
);
--> statement-breakpoint
ALTER TABLE "church_follows" ADD CONSTRAINT "church_follows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_follows" ADD CONSTRAINT "church_follows_tenant_id_church_directory_entries_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."church_directory_entries"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "church_follows_tenant_idx" ON "church_follows" USING btree ("tenant_id");--> statement-breakpoint
-- Private to the person (row-level security by user). The app role reads and deletes its own rows and cannot insert: a follow goes through church_follow(), which checks that the
-- church is opted in and verified in the directory. The data export and account deletion include it.
DO $$
DECLARE definition text; patched text;
BEGIN
  ALTER TABLE public.church_follows ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.church_follows FORCE ROW LEVEL SECURITY;
  GRANT SELECT, DELETE ON public.church_follows TO harvest_app;
  EXECUTE format($p$CREATE POLICY own_follows ON public.church_follows TO harvest_app, %I
    USING (user_id = nullif(current_setting('app.user_id', true),''))
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true),''))$p$, current_user);
  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'personalPrayers',$p$, $p$SELECT 'churchFollows', coalesce(jsonb_agg(to_jsonb(c) - 'user_id'),'[]') FROM public.church_follows c WHERE c.user_id = actor
    UNION ALL SELECT 'personalPrayers',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing follows export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := replace(definition, 'DELETE FROM public.personal_prayers WHERE user_id = actor;', $p$DELETE FROM public.church_follows WHERE user_id = actor;
  DELETE FROM public.personal_prayers WHERE user_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing follows deletion anchor'; END IF;
  EXECUTE patched;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.church_follow(p_tenant uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); listed boolean;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL THEN RETURN false; END IF;
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  -- The resets blank app.user_id too; put the caller's own verified id back so the row policy sees the same person.
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.church_directory_read', 'on', true);
  -- The same predicate as church_directory_search: opted in, verified, published profile with a public name, so only a church the person can see can be followed.
  SELECT true INTO listed FROM public.church_directory_entries e
    JOIN public.ministry_profiles p ON p.tenant_id = e.tenant_id AND p.published
    JOIN public.ministry_profile_fields n ON n.tenant_id = e.tenant_id AND n.field = 'name' AND n.visibility = 'public'
    WHERE e.tenant_id = p_tenant AND e.opted_in AND e.verified_at IS NOT NULL;
  IF listed THEN
    INSERT INTO public.church_follows (user_id, tenant_id) VALUES (actor, p_tenant) ON CONFLICT DO NOTHING;
  END IF;
  PERFORM set_config('app.church_directory_read', '', true);
  RETURN coalesce(listed, false);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.church_follow(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.church_follow(uuid) TO harvest_app;
