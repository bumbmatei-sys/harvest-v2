-- The product page's "What is inside": each file's name, and its page count where the server has one, beside its type and size. Names only where a
-- signed-out person may open the product. Still no ids, storage keys or who added the file, and only files that are in the product.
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
  SELECT coalesce(jsonb_agg(jsonb_build_object('mime', f.mime, 'size', f.size, 'name', CASE WHEN item.visibility IN ('unlisted','listed','public') THEN f.name END, 'pages', (to_jsonb(f) ->> 'page_count')::integer) ORDER BY c.position), '[]'::jsonb) INTO result
    FROM public.catalog_files c JOIN public.files f ON f.tenant_id = c.tenant_id AND f.id = c.file_id
    WHERE c.tenant_id = item.tenant_id AND c.item_id = item.id AND f.visibility = 'private' AND f.status = 'ready';
  PERFORM set_config('app.catalog_tenant', '', true);
  RETURN result;
END $$;--> statement-breakpoint
-- The ministry of a product a signed-out person may open, for the address of its public page. The same id that address already shows.
CREATE OR REPLACE FUNCTION public.catalog_ministry(p_slug text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE target uuid;
BEGIN
  PERFORM set_config('app.catalog_slug', coalesce(p_slug, ''), true);
  SELECT i.tenant_id INTO target FROM public.catalog_items i WHERE i.slug = p_slug AND i.state = 'published' AND i.visibility IN ('listed','unlisted','public');
  PERFORM set_config('app.catalog_slug', '', true);
  RETURN target;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_ministry(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_ministry(text) TO harvest_app;
