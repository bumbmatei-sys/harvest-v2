ALTER TABLE "catalog_files" ADD COLUMN "title" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- The shown name beside each file where names are given: the public page, and the person's own files.
CREATE OR REPLACE FUNCTION public.catalog_landing_files(p_slug text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE item public.catalog_items%ROWTYPE; result jsonb;
BEGIN
  IF public.catalog_access(p_slug, 'metadata') IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.catalog_slug', p_slug, true);
  SELECT * INTO item FROM public.catalog_items i WHERE i.slug = p_slug AND i.state = 'published' AND i.kind = 'download';
  PERFORM set_config('app.catalog_slug', '', true);
  IF item.id IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.catalog_tenant', item.tenant_id::text, true);
  -- Free only: a product with a stored price answers nothing.
  IF EXISTS (SELECT FROM public.catalog_landings g WHERE g.tenant_id = item.tenant_id AND g.item_id = item.id AND g.price_cents IS NOT NULL) THEN
    PERFORM set_config('app.catalog_tenant', '', true);
    RETURN '[]'::jsonb;
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('mime', f.mime, 'size', f.size, 'name', CASE WHEN item.visibility IN ('unlisted','listed','public') THEN f.name END, 'pages', (to_jsonb(f) ->> 'page_count')::integer)
      || CASE WHEN c.title <> '' AND item.visibility IN ('unlisted','listed','public') THEN jsonb_build_object('title', c.title) ELSE '{}'::jsonb END ORDER BY c.position), '[]'::jsonb) INTO result
    FROM public.catalog_files c JOIN public.files f ON f.tenant_id = c.tenant_id AND f.id = c.file_id
    WHERE c.tenant_id = item.tenant_id AND c.item_id = item.id AND f.visibility = 'private' AND f.status = 'ready';
  PERFORM set_config('app.catalog_tenant', '', true);
  RETURN result;
END $$;--> statement-breakpoint
DO $$ DECLARE definition text; patched text;
  anchor constant text := $a$jsonb_build_object('id',f.id,'name',f.name) ORDER BY l.position$a$;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.catalog_access(text,text,uuid)'::regprocedure);
  patched := pg_catalog.replace(definition, anchor, $s$jsonb_strip_nulls(jsonb_build_object('id',f.id,'name',f.name,'title',nullif(l.title,''))) ORDER BY l.position$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing catalog file list anchor'; END IF;
  EXECUTE patched;
END $$;
