CREATE TABLE "activity_reads" (
	"user_id" text PRIMARY KEY NOT NULL,
	"read_until" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "community_post_saves" (
	"user_id" text NOT NULL,
	"post_id" uuid NOT NULL,
	"community_slug" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_post_saves_user_id_post_id_pk" PRIMARY KEY("user_id","post_id")
);
--> statement-breakpoint
ALTER TABLE "church_follows" DROP CONSTRAINT "church_follows_tenant_id_church_directory_entries_tenant_id_fk";
--> statement-breakpoint
ALTER TABLE "activity_reads" ADD CONSTRAINT "activity_reads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_post_saves" ADD CONSTRAINT "community_post_saves_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_post_saves" ADD CONSTRAINT "community_post_saves_post_id_community_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."community_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_post_saves_user_idx" ON "community_post_saves" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "community_post_saves_post_idx" ON "community_post_saves" USING btree ("post_id");--> statement-breakpoint
ALTER TABLE "church_follows" ADD CONSTRAINT "church_follows_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Own rows only. The sweep flag lets the database remove saves of a post that was deleted, whoever saved it.
DO $$
DECLARE item record; original text; patched text; anchor text := '''app.community_stats_write''';
  replacement text := anchor || ',''app.post_saves_sweep'',''app.follower_total''';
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
--> statement-breakpoint
DO $$
DECLARE definition text; patched text; relation text;
  own constant text := $o$user_id = nullif(current_setting('app.user_id', true), '')$o$;
BEGIN
  FOREACH relation IN ARRAY ARRAY['community_post_saves', 'activity_reads'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', relation);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, harvest_app', relation);
    EXECUTE format('CREATE POLICY own_rows ON public.%I TO harvest_app, %I USING (%s) WITH CHECK (%s)', relation, current_user, own, own);
  END LOOP;
  GRANT SELECT, INSERT, DELETE ON public.community_post_saves TO harvest_app;
  GRANT SELECT, INSERT, UPDATE ON public.activity_reads TO harvest_app;
  EXECUTE format($p$CREATE POLICY deleted_post ON public.community_post_saves TO %I
    USING (current_setting('app.post_saves_sweep', true) = 'on') WITH CHECK (false)$p$, current_user);
  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'personalPrayers',$p$, $p$SELECT 'savedPosts', coalesce(jsonb_agg(to_jsonb(s) - 'user_id'),'[]') FROM public.community_post_saves s WHERE s.user_id = actor
    UNION ALL SELECT 'activityRead', coalesce(jsonb_agg(to_jsonb(a) - 'user_id'),'[]') FROM public.activity_reads a WHERE a.user_id = actor
    UNION ALL SELECT 'personalPrayers',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing saved posts export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := replace(definition, 'DELETE FROM public.church_follows WHERE user_id = actor;', $p$DELETE FROM public.community_post_saves WHERE user_id = actor;
  DELETE FROM public.activity_reads WHERE user_id = actor;
  DELETE FROM public.church_follows WHERE user_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing saved posts deletion anchor'; END IF;
  EXECUTE patched;
  PERFORM public.account_guard_table('public.community_post_saves'::regclass, 'user_id');
  PERFORM public.account_guard_table('public.activity_reads'::regclass, 'user_id');
END $$;
--> statement-breakpoint
-- A deleted post (by its author or a host) disappears from everyone's saved list.
CREATE FUNCTION public.post_saves_sweep() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM set_config('app.post_saves_sweep', 'on', true);
  DELETE FROM public.community_post_saves WHERE post_id = NEW.id;
  PERFORM set_config('app.post_saves_sweep', '', true);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.post_saves_sweep() FROM PUBLIC, harvest_app;
CREATE TRIGGER post_saves_sweep AFTER UPDATE OF removed_at ON public.community_posts FOR EACH ROW
  WHEN (NEW.removed_at IS NOT NULL) EXECUTE FUNCTION public.post_saves_sweep();
--> statement-breakpoint
-- One follow record for churches and ministries: a church listed in the directory, or any ministry with a published public page. Following is
-- private to the person: it creates no contact, consent or subscription, and a ministry has no way to read who follows it.
CREATE OR REPLACE FUNCTION public.church_follow(p_tenant uuid) RETURNS boolean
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
  PERFORM set_config('app.bio_tenant', p_tenant::text, true);
  -- A church the directory shows (0288's rule: verified or confirmed within 12 months and 30 days), or a page anyone can already open.
  listed := EXISTS (SELECT FROM public.church_directory_entries e
      JOIN public.ministry_profiles p ON p.tenant_id = e.tenant_id AND p.published
      JOIN public.ministry_profile_fields n ON n.tenant_id = e.tenant_id AND n.field = 'name' AND n.visibility = 'public'
      WHERE e.tenant_id = p_tenant AND e.opted_in AND e.verified_at > now() - interval '12 months 30 days')
    OR EXISTS (SELECT FROM public.bio_pages WHERE tenant_id = p_tenant AND status = 'published');
  IF listed THEN
    INSERT INTO public.church_follows (user_id, tenant_id) VALUES (actor, p_tenant) ON CONFLICT DO NOTHING;
  END IF;
  PERFORM set_config('app.church_directory_read', '', true);
  PERFORM set_config('app.bio_tenant', '', true);
  RETURN listed;
END $$;
--> statement-breakpoint
-- The caller's followed ministries with only what each shows the public: its name and page address, or nulls once it shows neither.
CREATE FUNCTION public.followed_ministries() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); follow record; result jsonb := '[]'; shown text; address text; header text; unlisted boolean;
BEGIN
  IF actor IS NULL THEN RETURN result; END IF;
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.church_directory_read', 'on', true);
  FOR follow IN SELECT tenant_id, created_at FROM public.church_follows WHERE user_id = actor ORDER BY created_at DESC, tenant_id LIMIT 200 LOOP
    PERFORM set_config('app.bio_tenant', follow.tenant_id::text, true);
    address := NULL; header := NULL; unlisted := false;
    -- Read through jsonb: a page's "unlisted" choice is a later column, and a page without it is public.
    SELECT b.handle, nullif(btrim(b.published->>'name'), ''), coalesce(to_jsonb(b)->>'visibility', '') = 'unlisted' INTO address, header, unlisted
      FROM public.bio_pages b WHERE b.tenant_id = follow.tenant_id AND b.status = 'published';
    -- With a page of its own the profile's public name may fill in; without one, only a listing the directory still shows gives a name.
    shown := NULL;
    IF address IS NOT NULL THEN
      SELECT nullif(btrim(f.value #>> '{}'), '') INTO shown FROM public.ministry_profile_fields f
        JOIN public.ministry_profiles p ON p.tenant_id = f.tenant_id AND p.published
        WHERE f.tenant_id = follow.tenant_id AND f.field = 'name' AND f.visibility = 'public';
    ELSIF EXISTS (SELECT FROM public.church_directory_entries e WHERE e.tenant_id = follow.tenant_id AND e.verified_at > now() - interval '12 months 30 days') THEN
      shown := nullif(btrim(public.church_directory_card(follow.tenant_id) ->> 'name'), '');
    END IF;
    -- An unlisted page shows like one that is offline: the follow stays and can be removed.
    IF unlisted IS TRUE THEN address := NULL; header := NULL; shown := NULL; END IF;
    -- A published page with no name of its own or in Settings goes by its address.
    result := result || jsonb_build_object('tenantId', follow.tenant_id, 'name', coalesce(header, shown, '@' || address), 'handle', address, 'since', follow.created_at);
  END LOOP;
  PERFORM set_config('app.church_directory_read', '', true);
  PERFORM set_config('app.bio_tenant', '', true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.followed_ministries() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.followed_ministries() TO harvest_app;
--> statement-breakpoint
-- The activity feed dates an event by when it was first listed, not by when it happens.
DO $$
DECLARE definition text := pg_get_functiondef('public.ministry_public_events(text,text)'::regprocedure);
  pair text[];
BEGIN
  FOREACH pair SLICE 1 IN ARRAY ARRAY[ARRAY[$a$'going', q.going)$a$, $b$'going', q.going, 'listedAt', q.listed_at)$b$],
      ARRAY['p.online, p.show_location,', 'p.online, p.show_location, p.created_at AS listed_at,']] LOOP
    IF length(definition) - length(replace(definition, pair[1], '')) <> length(pair[1]) THEN RAISE EXCEPTION 'expected one "%" in ministry_public_events', pair[1]; END IF;
    definition := replace(definition, pair[1], pair[2]);
  END LOOP;
  EXECUTE definition;
END $$;
--> statement-breakpoint
-- The public page knows its address, not the ministry's id: follow, unfollow or (p_follow null) ask by address. Null when no page is published there.
CREATE FUNCTION public.ministry_follow_by_handle(p_handle text, p_follow boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); target uuid;
BEGIN
  IF actor IS NULL OR public.valid_bio_handle(p_handle) IS NOT TRUE THEN RETURN NULL; END IF;
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.bio_handle', p_handle, true);
  -- An unlisted page offers no follow; someone who already follows can still stop.
  SELECT b.tenant_id INTO target FROM public.bio_pages b WHERE b.handle = p_handle AND b.status = 'published'
    AND (p_follow IS FALSE OR coalesce(to_jsonb(b)->>'visibility', '') <> 'unlisted');
  PERFORM set_config('app.bio_handle', '', true);
  IF target IS NULL THEN RETURN NULL; END IF;
  IF p_follow THEN RETURN public.church_follow(target); END IF;
  IF p_follow IS FALSE THEN DELETE FROM public.church_follows WHERE user_id = actor AND tenant_id = target; RETURN false; END IF;
  RETURN EXISTS (SELECT FROM public.church_follows WHERE user_id = actor AND tenant_id = target);
END $$;
REVOKE ALL ON FUNCTION public.ministry_follow_by_handle(text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ministry_follow_by_handle(text, boolean) TO harvest_app;--> statement-breakpoint
-- How many people follow a ministry: for its owners and admins, a number and never who. Below five nothing is said (NULL), so one person cannot be told apart.
DO $$
BEGIN
  EXECUTE format($p$CREATE POLICY follower_total ON public.church_follows FOR SELECT TO %I
    USING (current_setting('app.follower_total', true) = 'on' AND tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$p$, current_user);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.ministry_follower_total(p_tenant uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor text := nullif(current_setting('app.user_id', true), '');
  prior jsonb := public.bio_scope_clear(true);
  total integer;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL THEN RAISE insufficient_privilege; END IF;
  PERFORM set_config('app.bio_tenant', p_tenant::text, true);
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  IF coalesce(public.ministry_profile_role(p_tenant), '') NOT IN ('owner', 'admin') THEN RAISE insufficient_privilege; END IF;
  PERFORM set_config('app.follower_total', 'on', true);
  SELECT count(*) INTO total FROM public.church_follows WHERE tenant_id = p_tenant;
  PERFORM set_config('app.follower_total', '', true);
  PERFORM public.bio_scope_restore(prior);
  RETURN CASE WHEN total >= 5 THEN total END;
END $$;
REVOKE ALL ON FUNCTION public.ministry_follower_total(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ministry_follower_total(uuid) TO harvest_app;
