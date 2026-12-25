-- PDFs block: only PDFs staff marked public (ready, not a social upload) reach a page. The list gives names and sizes; the storage key is given only
-- to the server's own route that streams one file inline. A visitor needs a published page; a manager of the page gets the same list for the editor.
-- No table or column changes.
CREATE FUNCTION public.bio_public_pdfs(p_handle text, p_tenant uuid, p_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior_files text := coalesce(current_setting('app.catalog_tenant', true), '');
  prior jsonb; target uuid; result jsonb := '[]'::jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  IF p_handle IS NULL THEN
    IF actor IS NOT NULL AND EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor AND public.bio_role_can(public.access_role(m.tenant_id, m.user_id, 'website', m.role_id))) THEN
      target := p_tenant;
    END IF;
  ELSIF public.valid_bio_handle(p_handle) IS TRUE AND coalesce(cardinality(p_ids), 0) <= 60 THEN
    prior := public.bio_scope_clear(false);
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT b.tenant_id INTO target FROM public.bio_pages b WHERE b.handle = p_handle AND b.status = 'published';
    PERFORM public.bio_scope_restore(prior);
  END IF;
  IF target IS NOT NULL AND NOT public.ministry_closing(target) THEN
    PERFORM set_config('app.catalog_tenant', target::text, true);
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'name', q.name, 'size', q.size) ORDER BY q.created_at DESC, q.id), '[]'::jsonb) INTO result
      FROM (SELECT f.id, f.name, f.size, f.created_at FROM public.files f
        WHERE f.tenant_id = target AND f.visibility = 'public' AND f.status = 'ready' AND f.mime = 'application/pdf' AND NOT f.social_upload
        ORDER BY coalesce(f.id = ANY (p_ids), false) DESC, f.created_at DESC, f.id LIMIT 60) q;
  END IF;
  PERFORM set_config('app.catalog_tenant', prior_files, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.bio_public_pdfs(text, uuid, uuid[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.bio_public_pdfs(text, uuid, uuid[]) TO harvest_app;--> statement-breakpoint
CREATE FUNCTION public.bio_public_pdf_open(p_handle text, p_id uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior_files text := coalesce(current_setting('app.catalog_tenant', true), ''); prior jsonb; target uuid; result jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  IF public.valid_bio_handle(p_handle) IS TRUE THEN
    prior := public.bio_scope_clear(false);
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT b.tenant_id INTO target FROM public.bio_pages b WHERE b.handle = p_handle AND b.status = 'published';
    PERFORM public.bio_scope_restore(prior);
  END IF;
  IF target IS NOT NULL AND NOT public.ministry_closing(target) THEN
    PERFORM set_config('app.catalog_tenant', target::text, true);
    SELECT jsonb_build_object('key', f.key, 'name', f.name, 'size', f.size) INTO result FROM public.files f
      WHERE f.tenant_id = target AND f.id = p_id AND f.visibility = 'public' AND f.status = 'ready' AND f.mime = 'application/pdf' AND NOT f.social_upload;
  END IF;
  PERFORM set_config('app.catalog_tenant', prior_files, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.bio_public_pdf_open(text, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.bio_public_pdf_open(text, uuid) TO harvest_app;
