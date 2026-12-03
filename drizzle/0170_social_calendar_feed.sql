CREATE TABLE "social_calendar_feeds" (
	"tenant_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_calendar_feed_pk" PRIMARY KEY("tenant_id","user_id"),
	CONSTRAINT "social_calendar_feed_token" CHECK ("social_calendar_feeds"."token_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "social_calendar_feeds" ADD CONSTRAINT "social_calendar_feed_membership_fk" FOREIGN KEY ("tenant_id","user_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "social_calendar_feed_token_idx" ON "social_calendar_feeds" USING btree ("token_hash");--> statement-breakpoint
-- Each person sees and manages only their own link, while they hold social access (owner or admin, or a collaborator with Social at manage) in the
-- request's ministry. The app role can create and delete its own row (replacing is delete, then insert); the secret's hash never leaves the database through it.
ALTER TABLE public.social_calendar_feeds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_calendar_feeds FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.social_calendar_feeds FROM PUBLIC, harvest_app;
CREATE POLICY social_calendar_feed_own ON public.social_calendar_feeds TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND user_id = nullif(current_setting('app.user_id', true), '')
    AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = social_calendar_feeds.tenant_id AND m.user_id = social_calendar_feeds.user_id
      AND public.access_role(m.tenant_id, m.user_id, 'social', m.role_id) IN ('owner', 'admin')))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND user_id = nullif(current_setting('app.user_id', true), '')
    AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = social_calendar_feeds.tenant_id AND m.user_id = social_calendar_feeds.user_id
      AND public.access_role(m.tenant_id, m.user_id, 'social', m.role_id) IN ('owner', 'admin')));
GRANT SELECT (tenant_id, user_id, created_at), DELETE ON public.social_calendar_feeds TO harvest_app;
GRANT INSERT (tenant_id, user_id, token_hash) ON public.social_calendar_feeds TO harvest_app;
--> statement-breakpoint
-- The subscription address resolves to its person and ministry only through this function, by the hash of the secret in the address. It returns
-- nothing else; the caller then reads the posts as that person, so every access rule of the planner applies on each refresh.
-- Like every definer flag, app.social_feed_hash is cleared by the shared reset functions.
DO $$
DECLARE item record; original text; patched text; anchor text := '''app.community_stats_write''';
  replacement text := anchor || ',''app.social_feed_hash''';
BEGIN
  FOR item IN SELECT unnest(ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()']) AS signature LOOP
    original := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(original, anchor, replacement);
    IF pg_catalog.length(patched) - pg_catalog.length(original) <> pg_catalog.length(replacement) - pg_catalog.length(anchor) THEN
      RAISE EXCEPTION 'Expected one reset insertion point in %', item.signature;
    END IF;
    EXECUTE patched;
  END LOOP;
END $$;
DO $$ BEGIN
  EXECUTE format('CREATE POLICY social_calendar_feed_resolve ON public.social_calendar_feeds FOR SELECT TO %I USING (
    token_hash = nullif(current_setting(''app.social_feed_hash'', true), ''''))', current_user);
END $$;
CREATE FUNCTION public.social_calendar_feed_owner(p_hash text) RETURNS TABLE(tenant_id uuid, user_id text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := pg_catalog.current_setting('app.social_feed_hash', true);
BEGIN
  IF p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' THEN RETURN; END IF;
  PERFORM pg_catalog.set_config('app.social_feed_hash', p_hash, true);
  RETURN QUERY SELECT f.tenant_id, f.user_id FROM public.social_calendar_feeds f WHERE f.token_hash = p_hash;
  PERFORM pg_catalog.set_config('app.social_feed_hash', coalesce(prior, ''), true);
END $$;
REVOKE ALL ON FUNCTION public.social_calendar_feed_owner(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.social_calendar_feed_owner(text) TO harvest_app;
