-- The page's Articles block (founder drawings, 24 Dec 2026). A visitor's page is found by its address; its ministry's published articles are then read
-- through the blog's own published-only functions, so the same rules apply as on the public article list. No table or column changes.
CREATE FUNCTION public.bio_public_articles(p_handle text, p_slugs text[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.bio_scope_clear(false); ministry uuid; cards jsonb; listed jsonb; result jsonb;
BEGIN
  IF public.valid_bio_handle(p_handle) IS TRUE THEN
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT tenant_id INTO ministry FROM public.bio_pages WHERE handle = p_handle AND status = 'published';
  END IF;
  PERFORM public.bio_scope_restore(prior);
  IF ministry IS NOT NULL THEN
    cards := public.blog_public_latest(ministry, 3, p_slugs);
    IF jsonb_array_length(cards) > 0 THEN
      listed := public.blog_public_index(cards->0->>'handle', 1, 1);
      result := jsonb_build_object('handle', cards->0->>'handle', 'total', coalesce((listed->>'total')::integer, 0), 'posts', cards);
    END IF;
  END IF;
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.bio_public_articles(text, text[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.bio_public_articles(text, text[]) TO harvest_app;--> statement-breakpoint
-- The article list's "back": the ministry's published page address for a blog address (the two are separate settings). NULL when there is no page.
CREATE FUNCTION public.bio_public_handle_for_blog(p_handle text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.blog_scope_clear(); blog public.blog_settings; result text;
BEGIN
  blog := public.blog_scoped(p_handle);
  IF blog.tenant_id IS NOT NULL THEN
    PERFORM set_config('app.bio_tenant', blog.tenant_id::text, true);
    SELECT handle INTO result FROM public.bio_pages WHERE tenant_id = blog.tenant_id AND status = 'published';
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.bio_public_handle_for_blog(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.bio_public_handle_for_blog(text) TO harvest_app;
