ALTER TABLE "catalog_landings" ADD COLUMN "sample_file_ids" uuid[] DEFAULT ARRAY[]::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog_landings" ADD COLUMN "sample_source_id" uuid;--> statement-breakpoint
ALTER TABLE public.catalog_landings ADD CONSTRAINT catalog_landing_sample CHECK (cardinality(sample_file_ids) <= 3);--> statement-breakpoint
-- A "Look inside" picture is a file of its own kind: the server marks it, and only the product page's route serves it.
ALTER TABLE "files" DROP CONSTRAINT "files_status";--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_status" CHECK ("files"."status" IN ('pending', 'uploaded', 'quarantined', 'ready', 'sample'));--> statement-breakpoint
-- "Look inside": the sample pictures of a published product's public page, for its picture route. Only marked pictures the landing names, in the
-- owner's order, while the file they were made from is still the product's; the file itself is never part of this.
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
    WHERE l.tenant_id = item.tenant_id AND l.item_id = item.id AND f.status = 'sample' AND f.mime = 'image/jpeg'
      AND EXISTS (SELECT FROM public.catalog_files c WHERE c.tenant_id = l.tenant_id AND c.item_id = l.item_id AND c.file_id = l.sample_source_id);
  PERFORM set_config('app.catalog_tenant', '', true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_landing_sample(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_landing_sample(text) TO harvest_app;
