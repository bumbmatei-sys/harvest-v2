-- PDFs block. A file reaches a page only when someone who may edit the page put it in a PDFs block (the block's "added" list, published with the
-- page), and only while it is a ready, public PDF that no product or lesson holds. The page count is read on the server when a public PDF is
-- uploaded. The storage key is given only to the server's own route that streams one file to the page's reader.
ALTER TABLE "files" ADD COLUMN "page_count" integer;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_page_count" CHECK ("files"."page_count" between 1 and 100000);--> statement-breakpoint
-- The checks below look up lesson attachments of the same ministry, under the same setting as the files they exclude.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY bio_pdf_attachment_check ON public.catalog_lesson_attachments FOR SELECT TO %I
    USING (tenant_id = nullif(current_setting('app.catalog_tenant', true), '')::uuid)$p$, current_user);
END $$;--> statement-breakpoint
CREATE FUNCTION public.bio_public_pdfs(p_handle text, p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior_files text := coalesce(current_setting('app.catalog_tenant', true), '');
  prior jsonb; target uuid; published jsonb; marked uuid[]; result jsonb := '[]'::jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  IF p_handle IS NULL THEN
    -- The editor: every public PDF the ministry has, to choose from.
    IF actor IS NOT NULL AND EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor AND public.bio_role_can(public.access_role(m.tenant_id, m.user_id, 'website', m.role_id))) THEN
      target := p_tenant;
    END IF;
  ELSIF public.valid_bio_handle(p_handle) IS TRUE THEN
    prior := public.bio_scope_clear(false);
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT b.tenant_id, b.published INTO target, published FROM public.bio_pages b WHERE b.handle = p_handle AND b.status = 'published';
    PERFORM public.bio_scope_restore(prior);
    SELECT coalesce(array_agg(x.value::uuid), ARRAY[]::uuid[]) INTO marked
      FROM jsonb_array_elements(coalesce(published -> 'blocks', '[]'::jsonb)) b(block)
      CROSS JOIN LATERAL jsonb_array_elements_text(coalesce(b.block -> 'added', '[]'::jsonb)) x(value)
      WHERE b.block ->> 'type' = 'pdfs' AND NOT coalesce((b.block ->> 'hidden')::boolean, false);
  END IF;
  IF target IS NOT NULL AND NOT public.ministry_closing(target) THEN
    PERFORM set_config('app.catalog_tenant', target::text, true);
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'name', q.name, 'size', q.size, 'pages', q.page_count) ORDER BY q.created_at DESC, q.id), '[]'::jsonb) INTO result
      FROM (SELECT f.id, f.name, f.size, f.page_count, f.created_at FROM public.files f
        WHERE f.tenant_id = target AND f.visibility = 'public' AND f.status = 'ready' AND f.mime = 'application/pdf' AND NOT f.social_upload
          AND (p_handle IS NULL OR f.id = ANY (marked))
          AND NOT EXISTS (SELECT FROM public.catalog_files c WHERE c.tenant_id = f.tenant_id AND c.file_id = f.id)
          AND NOT EXISTS (SELECT FROM public.catalog_lesson_attachments a WHERE a.tenant_id = f.tenant_id AND a.file_id = f.id)
        ORDER BY f.created_at DESC, f.id LIMIT 500) q;
  END IF;
  PERFORM set_config('app.catalog_tenant', prior_files, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.bio_public_pdfs(text, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.bio_public_pdfs(text, uuid) TO harvest_app;--> statement-breakpoint
CREATE FUNCTION public.bio_public_pdf_open(p_handle text, p_id uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior_files text := coalesce(current_setting('app.catalog_tenant', true), ''); prior jsonb; target uuid; published jsonb; result jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  IF public.valid_bio_handle(p_handle) IS TRUE THEN
    prior := public.bio_scope_clear(false);
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT b.tenant_id, b.published INTO target, published FROM public.bio_pages b WHERE b.handle = p_handle AND b.status = 'published';
    PERFORM public.bio_scope_restore(prior);
  END IF;
  IF target IS NOT NULL AND NOT public.ministry_closing(target) AND EXISTS (
      SELECT FROM jsonb_array_elements(coalesce(published -> 'blocks', '[]'::jsonb)) b(block)
      WHERE b.block ->> 'type' = 'pdfs' AND NOT coalesce((b.block ->> 'hidden')::boolean, false) AND coalesce(b.block -> 'added', '[]'::jsonb) ? p_id::text) THEN
    PERFORM set_config('app.catalog_tenant', target::text, true);
    SELECT jsonb_build_object('key', f.key, 'name', f.name, 'size', f.size) INTO result FROM public.files f
      WHERE f.tenant_id = target AND f.id = p_id AND f.visibility = 'public' AND f.status = 'ready' AND f.mime = 'application/pdf' AND NOT f.social_upload
        AND NOT EXISTS (SELECT FROM public.catalog_files c WHERE c.tenant_id = f.tenant_id AND c.file_id = f.id)
        AND NOT EXISTS (SELECT FROM public.catalog_lesson_attachments a WHERE a.tenant_id = f.tenant_id AND a.file_id = f.id);
  END IF;
  PERFORM set_config('app.catalog_tenant', prior_files, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.bio_public_pdf_open(text, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.bio_public_pdf_open(text, uuid) TO harvest_app;
--> statement-breakpoint
-- A tap on the PDFs or the livestream block counts like the other blocks' taps. Edited in place, as 0286 does, to keep what it added.
DO $$
DECLARE definition text := pg_get_functiondef('public.bio_record_click_scoped(text,text,text)'::regprocedure);
  listed constant text := $c$'locations','contacts')$c$;
BEGIN
  IF length(definition) - length(replace(definition, listed, '')) <> length(listed) THEN
    RAISE EXCEPTION 'expected one clickable list in bio_record_click_scoped';
  END IF;
  EXECUTE replace(definition, listed, $c$'locations','contacts','pdfs','stream')$c$);
END $$;
