-- The public article page names its writer and ends with what the article was linked to.
-- Writer: the person who created the article, only with their own yes for articles (a choice of its own, off by default: the yes for courses and
-- products does not count) while they are still an owner or admin; the name, never an id. Closing card: the published fundraiser of a project the article is linked to, and only as give_public_page
-- answers it, so nothing appears that the public could not already open. The flag holds the ministry id, is set only inside blog_public_post, cleared
-- before it returns, and listed in the reset functions below.
ALTER TABLE "workspace_authors" ADD COLUMN "articles" boolean DEFAULT false NOT NULL;--> statement-breakpoint
GRANT UPDATE (articles) ON public.workspace_authors TO harvest_app;--> statement-breakpoint
CREATE POLICY blog_closing ON public.campaign_links FOR SELECT TO CURRENT_USER
  USING (article_id IS NOT NULL AND tenant_id = nullif(current_setting('app.blog_closing', true), '')::uuid);--> statement-breakpoint
CREATE POLICY blog_closing ON public.fundraising_campaigns FOR SELECT TO CURRENT_USER
  USING (tenant_id = nullif(current_setting('app.blog_closing', true), '')::uuid);--> statement-breakpoint
CREATE POLICY blog_closing ON public.fundraising_pages FOR SELECT TO CURRENT_USER
  USING (tenant_id = nullif(current_setting('app.blog_closing', true), '')::uuid);--> statement-breakpoint
DO $$ DECLARE fn text; def text; anchor constant text := quote_literal('app.author_read') || ',';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, anchor, '')) <> length(anchor) OR position('app.blog_closing' IN def) > 0 THEN
      RAISE EXCEPTION 'article page: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, anchor, anchor || quote_literal('app.blog_closing') || ',');
  END LOOP;
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.blog_public_post(p_handle text, p_slug text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.blog_scope_clear(); blog public.blog_settings; post public.blog_posts; result jsonb;
  writer text; give text; page jsonb;
BEGIN
  blog := public.blog_scoped(p_handle);
  IF blog.tenant_id IS NOT NULL AND p_slug ~ '^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$' THEN
    SELECT * INTO post FROM public.blog_posts p WHERE p.tenant_id = blog.tenant_id AND p.slug = p_slug AND p.status = 'published' AND p.harvest_page;
    IF FOUND THEN
      -- The writers' names are read while this flag is on: only those who said yes for articles.
      PERFORM pg_catalog.set_config('app.author_read', 'on', true);
      SELECT u.name INTO writer FROM public.workspace_authors a
        JOIN public.workspace_members m ON m.tenant_id = a.tenant_id AND m.user_id = a.user_id
        JOIN public.users u ON u.id = a.user_id
        WHERE a.tenant_id = blog.tenant_id AND a.user_id = post.created_by AND a.articles
          AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin') AND pg_catalog.length(pg_catalog.btrim(u.name)) > 0;
      result := public.blog_card(post) || pg_catalog.jsonb_build_object('body', post.body, 'seoTitle', post.seo_title, 'seoDescription', post.seo_description,
        'shareId', post.share_file_id, 'updatedAt', post.updated_at, 'blog', pg_catalog.jsonb_build_object('handle', blog.handle, 'title', blog.title),
        'writer', writer,
        'more', coalesce((SELECT pg_catalog.jsonb_agg(public.blog_card(o) || pg_catalog.jsonb_build_object('writer', (SELECT u.name FROM public.workspace_authors a
            JOIN public.workspace_members m ON m.tenant_id = a.tenant_id AND m.user_id = a.user_id
            JOIN public.users u ON u.id = a.user_id
            WHERE a.tenant_id = blog.tenant_id AND a.user_id = o.created_by AND a.articles
              AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin') AND pg_catalog.length(pg_catalog.btrim(u.name)) > 0))
          ORDER BY o.published_at DESC, o.id) FROM (SELECT * FROM public.blog_posts x
          WHERE x.tenant_id = blog.tenant_id AND x.status = 'published' AND x.harvest_page AND x.id <> post.id ORDER BY x.published_at DESC, x.id LIMIT 3) o), '[]'::jsonb));
      PERFORM pg_catalog.set_config('app.author_read', '', true);
      PERFORM pg_catalog.set_config('app.blog_closing', blog.tenant_id::text, true);
      SELECT f.slug INTO give FROM public.campaign_links l
        JOIN public.fundraising_campaigns c ON c.tenant_id = l.tenant_id AND c.campaign_id = l.campaign_id AND c.status = 'published'
        JOIN public.fundraising_pages f ON f.tenant_id = c.tenant_id AND f.fundraising_id = c.id
        WHERE l.tenant_id = blog.tenant_id AND l.article_id = post.id ORDER BY l.created_at DESC, f.slug LIMIT 1;
      PERFORM pg_catalog.set_config('app.blog_closing', '', true);
      IF give IS NOT NULL THEN page := public.give_public_page(give); END IF;
      result := result || pg_catalog.jsonb_build_object('closing', CASE WHEN page IS NULL THEN NULL
        ELSE pg_catalog.jsonb_build_object('slug', page->>'slug', 'title', page->>'title', 'description', page->'description') END);
    END IF;
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN result;
END $$;
