-- Courses and products block: the cards of a page, with public columns only. A visitor (p_handle, a published page) gets the published items a signed-out
-- person can open: listed or public ones, plus an unlisted one only when the page names it. A manager of the page (p_tenant, checked like the other page
-- readers) gets every item a visitor could open, for the editor's picker and preview. Hidden, community-only, draft and archived items never leave.
-- No table or column changes.
CREATE FUNCTION public.bio_public_catalog(p_handle text, p_tenant uuid, p_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior_catalog text := coalesce(current_setting('app.catalog_tenant', true), '');
  prior jsonb; target uuid; manager boolean := false; result jsonb := '[]'::jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  IF p_handle IS NULL THEN
    IF actor IS NOT NULL AND EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor AND public.bio_role_can(public.access_role(m.tenant_id, m.user_id, 'website', m.role_id))) THEN
      target := p_tenant;
      manager := true;
    END IF;
  ELSIF public.valid_bio_handle(p_handle) IS TRUE AND coalesce(cardinality(p_ids), 0) <= 60 THEN
    prior := public.bio_scope_clear(false);
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT b.tenant_id INTO target FROM public.bio_pages b WHERE b.handle = p_handle AND b.status = 'published';
    PERFORM public.bio_scope_restore(prior);
  END IF;
  IF target IS NOT NULL THEN
    PERFORM set_config('app.catalog_tenant', target::text, true);
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'kind', q.kind, 'slug', q.slug, 'title', q.title, 'summary', q.summary, 'listed', q.listed,
        'cover', q.cover_file_id IS NOT NULL,
        'count', CASE WHEN q.kind = 'course'
          THEN (SELECT count(*) FROM public.catalog_lessons l WHERE l.tenant_id = target AND l.item_id = q.id AND l.published)
          ELSE (SELECT count(*) FROM public.catalog_files c JOIN public.files f ON f.tenant_id = c.tenant_id AND f.id = c.file_id
            WHERE c.tenant_id = target AND c.item_id = q.id AND f.status = 'ready' AND f.visibility = 'private') END,
        'free', q.price_label = 'Free' AND NOT EXISTS (SELECT FROM public.catalog_landings g WHERE g.tenant_id = target AND g.item_id = q.id AND g.price_cents IS NOT NULL))
        ORDER BY q.updated_at DESC, q.id), '[]'::jsonb) INTO result
      FROM (SELECT i.id, i.kind, i.slug, i.title, i.summary, i.cover_file_id, i.price_label, i.updated_at, i.visibility IN ('listed', 'public') AS listed
        FROM public.catalog_items i
        WHERE i.tenant_id = target AND i.state = 'published'
          AND (i.visibility IN ('listed', 'public') OR (i.visibility = 'unlisted' AND (manager OR i.id = ANY (coalesce(p_ids, ARRAY[]::uuid[])))))
        ORDER BY coalesce(i.id = ANY (p_ids), false) DESC, i.updated_at DESC, i.id LIMIT 60) q;
  END IF;
  PERFORM set_config('app.catalog_tenant', prior_catalog, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.bio_public_catalog(text, uuid, uuid[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.bio_public_catalog(text, uuid, uuid[]) TO harvest_app;
