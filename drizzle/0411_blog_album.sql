CREATE TABLE "blog_album_photos" (
	"tenant_id" uuid NOT NULL,
	"post_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"caption" text DEFAULT '' NOT NULL,
	"added_by" text,
	"chosen" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "blog_album_photos_tenant_id_post_id_file_id_pk" PRIMARY KEY("tenant_id","post_id","file_id"),
	CONSTRAINT "blog_album_photos_caption" CHECK (length("blog_album_photos"."caption") <= 300),
	CONSTRAINT "blog_album_photos_position" CHECK ("blog_album_photos"."position" between 0 and 49)
);
--> statement-breakpoint
ALTER TABLE "blog_posts" ADD COLUMN "campaign_id" uuid;--> statement-breakpoint
ALTER TABLE "blog_album_photos" ADD CONSTRAINT "blog_album_photos_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blog_album_photos" ADD CONSTRAINT "blog_album_photos_post_fk" FOREIGN KEY ("tenant_id","post_id") REFERENCES "public"."blog_posts"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blog_album_photos" ADD CONSTRAINT "blog_album_photos_file_fk" FOREIGN KEY ("tenant_id","file_id") REFERENCES "public"."files"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "blog_album_photos_order_idx" ON "blog_album_photos" USING btree ("tenant_id","post_id","position");--> statement-breakpoint
CREATE INDEX "blog_album_photos_file_idx" ON "blog_album_photos" USING btree ("tenant_id","file_id");--> statement-breakpoint
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_campaign_fk" FOREIGN KEY ("tenant_id","campaign_id") REFERENCES "public"."campaigns"("tenant_id","id") ON DELETE SET NULL ("campaign_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "blog_posts_campaign_idx" ON "blog_posts" USING btree ("tenant_id","campaign_id");--> statement-breakpoint
ALTER TABLE "blog_posts" ADD COLUMN "kind" text DEFAULT 'article' NOT NULL;--> statement-breakpoint
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_kind" CHECK ("blog_posts"."kind" in ('article', 'report'));--> statement-breakpoint
GRANT UPDATE (kind) ON public.blog_posts TO harvest_app;--> statement-breakpoint
ALTER TABLE "blog_posts" ADD COLUMN "show_project" boolean DEFAULT false NOT NULL;--> statement-breakpoint
GRANT UPDATE (show_project) ON public.blog_posts TO harvest_app;--> statement-breakpoint
-- A mission report: an article with an album. Staff who manage the website keep the album; a visitor reads only the chosen photos of a published article,
-- through blog_public_album and blog_public_image, which never name who added one.
-- When a project is deleted the database clears the article's link to it. That one change, and nothing else, passes the article guard without a new version.
DO $guard$
DECLARE body text := pg_catalog.pg_get_functiondef('public.blog_posts_guard()'::regprocedure);
  anchor constant text := 'IF TG_OP = ''INSERT'' THEN';
BEGIN
  IF pg_catalog.strpos(body, anchor) = 0 THEN RAISE EXCEPTION 'blog_posts_guard anchor missing'; END IF;
  EXECUTE pg_catalog.replace(body, anchor, 'IF TG_OP = ''UPDATE'' AND OLD.campaign_id IS NOT NULL AND NEW.campaign_id IS NULL
    AND pg_catalog.to_jsonb(NEW) - ''campaign_id'' = pg_catalog.to_jsonb(OLD) - ''campaign_id'' THEN RETURN NEW; END IF;
  ' || anchor);
END $guard$;--> statement-breakpoint
ALTER TABLE public.blog_album_photos ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.blog_album_photos FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.blog_album_photos FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.blog_album_photos TO harvest_app;--> statement-breakpoint
GRANT UPDATE (position, caption, chosen) ON public.blog_album_photos TO harvest_app;--> statement-breakpoint
CREATE POLICY blog_album_read ON public.blog_album_photos FOR SELECT TO harvest_app USING (public.blog_can(tenant_id));--> statement-breakpoint
CREATE POLICY blog_album_add ON public.blog_album_photos FOR INSERT TO harvest_app
  WITH CHECK (public.blog_can(tenant_id) AND added_by = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY blog_album_change ON public.blog_album_photos FOR UPDATE TO harvest_app USING (public.blog_can(tenant_id)) WITH CHECK (public.blog_can(tenant_id));--> statement-breakpoint
CREATE POLICY blog_album_remove ON public.blog_album_photos FOR DELETE TO harvest_app USING (public.blog_can(tenant_id));--> statement-breakpoint
-- Only a ready picture of the same ministry goes in (never a social upload), and an album holds fifty.
CREATE FUNCTION public.blog_album_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM public.files f WHERE f.tenant_id = NEW.tenant_id AND f.id = NEW.file_id AND f.status = 'ready' AND NOT f.social_upload
      AND f.mime IN ('image/jpeg', 'image/png', 'image/webp')) THEN
    RAISE EXCEPTION 'album picture unavailable' USING ERRCODE = '23514';
  END IF;
  IF (SELECT count(*) FROM public.blog_album_photos a WHERE a.tenant_id = NEW.tenant_id AND a.post_id = NEW.post_id) >= 50 THEN
    RAISE EXCEPTION 'album is full' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.blog_album_guard() FROM PUBLIC;--> statement-breakpoint
CREATE TRIGGER blog_album_guard BEFORE INSERT ON public.blog_album_photos FOR EACH ROW EXECUTE FUNCTION public.blog_album_guard();--> statement-breakpoint
-- The public definers reach the album of the one blog their entry function named, and one of its pictures.
DO $$
BEGIN
  EXECUTE format($p$CREATE POLICY blog_public_definer ON public.blog_album_photos FOR SELECT TO %I
    USING (tenant_id = nullif(current_setting('app.blog_public_tenant', true), '')::uuid AND chosen
      AND EXISTS (SELECT FROM public.blog_posts p WHERE p.tenant_id = blog_album_photos.tenant_id AND p.id = blog_album_photos.post_id AND p.status = 'published' AND p.harvest_page))$p$, current_user);
END $$;--> statement-breakpoint
ALTER POLICY blog_public_definer ON public.files USING (tenant_id = nullif(current_setting('app.blog_public_tenant', true), '')::uuid
  AND id = nullif(current_setting('app.blog_public_file', true), '')::uuid AND status = 'ready' AND NOT social_upload
  AND mime IN ('image/jpeg', 'image/png', 'image/webp')
  AND (EXISTS (SELECT FROM public.blog_posts p WHERE p.tenant_id = files.tenant_id AND p.harvest_page AND p.status = 'published'
          AND (p.cover_file_id = files.id OR p.share_file_id = files.id OR files.id = ANY (p.image_ids)))
    OR EXISTS (SELECT FROM public.blog_album_photos a WHERE a.tenant_id = files.tenant_id AND a.file_id = files.id)));--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.blog_public_image(p_handle text, p_file uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.blog_scope_clear(); blog public.blog_settings; result jsonb;
BEGIN
  blog := public.blog_scoped(p_handle);
  IF blog.tenant_id IS NOT NULL AND p_file IS NOT NULL AND (EXISTS (SELECT FROM public.blog_posts p WHERE p.tenant_id = blog.tenant_id AND p.status = 'published' AND p.harvest_page
        AND (p.cover_file_id = p_file OR p.share_file_id = p_file OR p_file = ANY (p.image_ids)))
      OR EXISTS (SELECT FROM public.blog_album_photos a WHERE a.tenant_id = blog.tenant_id AND a.file_id = p_file)) THEN
    PERFORM pg_catalog.set_config('app.blog_public_file', p_file::text, true);
    SELECT pg_catalog.jsonb_build_object('key', f.key, 'name', f.name, 'mime', f.mime) INTO result FROM public.files f
      WHERE f.tenant_id = blog.tenant_id AND f.id = p_file AND f.status = 'ready' AND f.mime IN ('image/jpeg', 'image/png', 'image/webp');
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN result;
END $$;--> statement-breakpoint
-- The article's album and the name of the project it reports on. Nothing about who added a photo leaves the database. Taking the article back closes it.
CREATE FUNCTION public.blog_public_album(p_handle text, p_slug text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.blog_scope_clear(); blog public.blog_settings; post public.blog_posts; photos jsonb; project text;
BEGIN
  blog := public.blog_scoped(p_handle);
  IF blog.tenant_id IS NOT NULL AND p_slug ~ '^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$' THEN
    SELECT * INTO post FROM public.blog_posts p WHERE p.tenant_id = blog.tenant_id AND p.slug = p_slug AND p.status = 'published' AND p.harvest_page;
    IF FOUND THEN
      SELECT coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', a.file_id, 'caption', a.caption) ORDER BY a.position, a.file_id), '[]'::jsonb) INTO photos
        FROM public.blog_album_photos a WHERE a.tenant_id = blog.tenant_id AND a.post_id = post.id;
      IF post.campaign_id IS NOT NULL AND post.show_project THEN
        PERFORM pg_catalog.set_config('app.blog_report', blog.tenant_id::text, true);
        SELECT c.name INTO project FROM public.campaigns c WHERE c.tenant_id = blog.tenant_id AND c.id = post.campaign_id;
        PERFORM pg_catalog.set_config('app.blog_report', '', true);
      END IF;
    END IF;
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN CASE WHEN photos IS NULL THEN NULL ELSE pg_catalog.jsonb_build_object('photos', photos, 'project', project) END;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.blog_public_album(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.blog_public_album(text, text) TO harvest_app;--> statement-breakpoint
CREATE POLICY blog_report ON public.campaigns FOR SELECT TO CURRENT_USER
  USING (tenant_id = nullif(current_setting('app.blog_report', true), '')::uuid);--> statement-breakpoint
-- The new flag is blanked by every scope reset, like every other flag an owner-role policy reads.
DO $$ DECLARE fn text; def text; anchor constant text := quote_literal('app.blog_closing') || ',';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, anchor, '')) <> length(anchor) OR position('app.blog_report' IN def) > 0 THEN
      RAISE EXCEPTION 'mission report: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, anchor, anchor || quote_literal('app.blog_report') || ',');
  END LOOP;
END $$;--> statement-breakpoint
-- A card says how many photos the article's album has ("Mission report, 24 photos").
-- A mission report is an article the writer made one. The public lists can show one kind or both.
CREATE FUNCTION public.blog_is_report(p public.blog_posts) RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p.kind = 'report'
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.blog_is_report(public.blog_posts) FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.blog_card(p public.blog_posts) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE body text := pg_catalog.btrim(pg_catalog.array_to_string(ARRAY(SELECT t #>> '{}' FROM pg_catalog.jsonb_path_query(p.body, 'strict $.**.text') AS t), ' '));
BEGIN
  RETURN pg_catalog.jsonb_build_object('slug', p.slug, 'title', p.title, 'excerpt', p.excerpt, 'publishedAt', p.published_at, 'coverId', p.cover_file_id,
    'lead', pg_catalog.left(body, 400), 'words', CASE WHEN body = '' THEN 0 ELSE pg_catalog.cardinality(pg_catalog.regexp_split_to_array(body, '\s+')) END,
    'photos', (SELECT count(*) FROM public.blog_album_photos a WHERE a.tenant_id = p.tenant_id AND a.post_id = p.id AND a.chosen), 'report', public.blog_is_report(p));
END $$;--> statement-breakpoint
-- The public lists take a kind ('articles', 'reports' or both). Same rules and same columns as before (0151, 0367).
DROP FUNCTION public.blog_public_index(text, integer, integer);--> statement-breakpoint
CREATE FUNCTION public.blog_public_index(p_handle text, p_page integer, p_size integer, p_kind text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.blog_scope_clear(); blog public.blog_settings; result jsonb; total integer; reports integer; everything integer;
  size integer := least(greatest(coalesce(p_size, 12), 1), 50); page integer := least(greatest(coalesce(p_page, 1), 1), 10000);
BEGIN
  blog := public.blog_scoped(p_handle);
  IF blog.tenant_id IS NOT NULL THEN
    SELECT count(*)::integer, count(*) FILTER (WHERE public.blog_is_report(p))::integer INTO everything, reports FROM public.blog_posts p WHERE p.tenant_id = blog.tenant_id AND p.status = 'published' AND p.harvest_page;
    total := CASE p_kind WHEN 'reports' THEN reports WHEN 'articles' THEN everything - reports ELSE everything END;
    result := pg_catalog.jsonb_build_object('handle', blog.handle, 'title', blog.title, 'intro', blog.intro, 'total', total, 'reports', reports, 'articles', everything - reports,
      'posts', coalesce((SELECT pg_catalog.jsonb_agg(public.blog_card(p) ORDER BY p.published_at DESC, p.id) FROM (SELECT * FROM public.blog_posts p
        WHERE p.tenant_id = blog.tenant_id AND p.status = 'published' AND p.harvest_page AND (p_kind IS NULL OR public.blog_is_report(p) = (p_kind = 'reports')) ORDER BY p.published_at DESC, p.id LIMIT size OFFSET (page - 1) * size) p), '[]'::jsonb));
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.blog_public_index(text, integer, integer, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.blog_public_index(text, integer, integer, text) TO harvest_app;--> statement-breakpoint
DROP FUNCTION public.blog_public_latest(uuid, integer, text[]);--> statement-breakpoint
CREATE FUNCTION public.blog_public_latest(p_tenant uuid, p_limit integer, p_slugs text[], p_kind text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.blog_scope_clear(); blog public.blog_settings; result jsonb := '[]'::jsonb; size integer := least(greatest(coalesce(p_limit, 3), 1), 12);
BEGIN
  IF p_tenant IS NOT NULL AND coalesce(cardinality(p_slugs), 0) <= 12 THEN
    PERFORM pg_catalog.set_config('app.blog_public_tenant', p_tenant::text, true);
    SELECT * INTO blog FROM public.blog_settings b WHERE b.tenant_id = p_tenant;
    IF FOUND THEN
      IF p_slugs IS NULL OR cardinality(p_slugs) = 0 THEN
        SELECT coalesce(pg_catalog.jsonb_agg(public.blog_card(p) || pg_catalog.jsonb_build_object('handle', blog.handle) ORDER BY p.published_at DESC, p.id), '[]'::jsonb) INTO result
          FROM (SELECT * FROM public.blog_posts p WHERE p.tenant_id = p_tenant AND p.status = 'published' AND p.harvest_page AND (p_kind IS NULL OR public.blog_is_report(p) = (p_kind = 'reports')) ORDER BY p.published_at DESC, p.id LIMIT size) p;
      ELSE
        SELECT coalesce(pg_catalog.jsonb_agg(public.blog_card(p) || pg_catalog.jsonb_build_object('handle', blog.handle) ORDER BY s.ord), '[]'::jsonb) INTO result
          FROM pg_catalog.unnest(p_slugs) WITH ORDINALITY AS s(slug, ord) JOIN public.blog_posts p ON p.tenant_id = p_tenant AND p.slug = s.slug AND p.status = 'published' AND p.harvest_page
            AND (p_kind IS NULL OR public.blog_is_report(p) = (p_kind = 'reports'));
      END IF;
    END IF;
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.blog_public_latest(uuid, integer, text[], text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.blog_public_latest(uuid, integer, text[], text) TO harvest_app;--> statement-breakpoint
DROP FUNCTION public.bio_public_articles(text, text[]);--> statement-breakpoint
CREATE FUNCTION public.bio_public_articles(p_handle text, p_slugs text[], p_kind text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.bio_scope_clear(false); ministry uuid; cards jsonb; listed jsonb; result jsonb;
BEGIN
  IF public.valid_bio_handle(p_handle) IS TRUE THEN
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT tenant_id INTO ministry FROM public.bio_pages WHERE handle = p_handle AND status = 'published';
  END IF;
  PERFORM public.bio_scope_restore(prior);
  IF ministry IS NOT NULL THEN
    cards := public.blog_public_latest(ministry, 3, p_slugs, p_kind);
    IF jsonb_array_length(cards) > 0 THEN
      listed := public.blog_public_index(cards->0->>'handle', 1, 1, p_kind);
      result := jsonb_build_object('handle', cards->0->>'handle', 'total', coalesce((listed->>'total')::integer, 0), 'posts', cards);
    END IF;
  END IF;
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.bio_public_articles(text, text[], text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.bio_public_articles(text, text[], text) TO harvest_app;--> statement-breakpoint
-- Who added a photo is detached when their account is deleted (the photo stays with the ministry) and is part of Download my data.
DO $$
DECLARE definition text; patched text;
  live constant text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$;
BEGIN
  EXECUTE format($p$CREATE POLICY account_erase_added_by ON public.blog_album_photos TO %I USING ((added_by IS NULL OR added_by = nullif(current_setting('app.user_id', true), '')) AND %s) WITH CHECK (added_by IS NULL)$p$, current_user, live);
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.blog_album_photos FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND added_by = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, $a$SELECT 'personalPins',$a$, $s$SELECT 'articlePhotos', coalesce(jsonb_agg(jsonb_build_object('ministryId', a.tenant_id, 'articleId', a.post_id, 'caption', a.caption, 'addedAt', a.created_at)), '[]') FROM public.blog_album_photos a WHERE a.added_by = actor
    UNION ALL SELECT 'personalPins',$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing article photo export anchor'; END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $s$UPDATE public.blog_album_photos SET added_by = NULL WHERE added_by = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing article photo deletion anchor'; END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
SELECT public.account_guard_table('public.blog_album_photos', 'added_by');
