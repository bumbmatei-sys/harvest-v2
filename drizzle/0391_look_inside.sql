ALTER TABLE "catalog_landings" ADD COLUMN "sample_file_ids" uuid[] DEFAULT ARRAY[]::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE public.catalog_landings ADD CONSTRAINT catalog_landing_sample CHECK (cardinality(sample_file_ids) <= 3);--> statement-breakpoint
-- "Look inside": the sample pictures of a published product's public page, for its picture route. Only ready images the landing names, in the
-- owner's order; the product's own files are never part of this.
CREATE FUNCTION public.catalog_landing_sample(p_slug text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE item public.catalog_items%ROWTYPE; result jsonb;
BEGIN
  IF public.catalog_access(p_slug, 'metadata') IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.catalog_slug', p_slug, true);
  SELECT * INTO item FROM public.catalog_items i WHERE i.slug = p_slug AND i.state = 'published' AND i.kind = 'download';
  PERFORM set_config('app.catalog_slug', '', true);
  IF item.id IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.catalog_tenant', item.tenant_id::text, true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('key', f.key, 'name', f.name, 'mime', f.mime) ORDER BY x.at), '[]'::jsonb) INTO result
    FROM public.catalog_landings l CROSS JOIN LATERAL unnest(l.sample_file_ids) WITH ORDINALITY x(file_id, at)
    JOIN public.files f ON f.tenant_id = l.tenant_id AND f.id = x.file_id
    WHERE l.tenant_id = item.tenant_id AND l.item_id = item.id AND f.status = 'ready' AND NOT f.social_upload AND f.mime IN ('image/jpeg','image/png','image/webp');
  PERFORM set_config('app.catalog_tenant', '', true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_landing_sample(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_landing_sample(text) TO harvest_app;
