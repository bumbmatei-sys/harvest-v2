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
