-- The public course page lists a published course's lessons: title, video or text, and minutes. Nothing of a lesson's content, and no id.
-- Who may see the course is decided by catalog_access first.
CREATE FUNCTION public.catalog_outline(p_slug text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE found_tenant uuid; found_item uuid; result jsonb;
BEGIN
  IF public.catalog_access(p_slug, 'metadata', NULL::uuid) IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.catalog_slug', p_slug, true);
  SELECT i.tenant_id, i.id INTO found_tenant, found_item FROM public.catalog_items i WHERE i.slug = p_slug AND i.kind = 'course';
  PERFORM set_config('app.catalog_slug', '', true);
  IF found_item IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.catalog_tenant', found_tenant::text, true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('title', l.title, 'video', l.video_provider IS NOT NULL, 'minutes', l.duration_minutes) ORDER BY l.position), '[]'::jsonb)
    INTO result FROM public.catalog_lessons l WHERE l.tenant_id = found_tenant AND l.item_id = found_item AND l.published;
  PERFORM set_config('app.catalog_tenant', '', true);
  RETURN result;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_outline(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_outline(text) TO harvest_app;
--> statement-breakpoint
-- The course page's Save needs to know whether Discover lists this one item, and under which id. Same rule as the public ministry page and Discover
-- (creator_visible_listings); an item that is not listed answers NULL, like an unknown address.
CREATE FUNCTION public.catalog_discover_id(p_slug text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE found_tenant uuid; found_item uuid; result uuid;
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM set_config('app.catalog_slug', coalesce(p_slug, ''), true);
  SELECT i.tenant_id, i.id INTO found_tenant, found_item FROM public.catalog_items i
    WHERE i.slug = p_slug AND i.state = 'published' AND i.visibility IN ('listed','public');
  PERFORM set_config('app.catalog_slug', '', true);
  IF found_item IS NOT NULL THEN
    PERFORM set_config('app.discover_read', 'on', true);
    SELECT v.resource_id INTO result FROM public.creator_visible_listings(found_tenant) v WHERE v.resource_id = found_item AND v.resource_type IN ('course','product');
  END IF;
  PERFORM public.community_definer_reset();
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  RETURN result;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_discover_id(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_discover_id(text) TO harvest_app;
