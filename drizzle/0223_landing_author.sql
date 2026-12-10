-- Author links on course and product pages. The landing read (public.catalog_landing) and the metadata read (catalog_access 'metadata') also name
-- the item's author, with the ministry id the author page lives under, when that author has a public author page in the item's ministry: the same
-- rule as /creators/{tenantId}/authors/{authorId}, which is public.catalog_directory filtered to the author (published, listed or public, opted in,
-- approved for its current fields, ministry not suspended, a non-empty account name). Otherwise the author is null. Nothing else changes.
CREATE FUNCTION public.catalog_public_author(p_tenant uuid, p_user text) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb; found jsonb;
BEGIN
  -- No author (a deleted account) is never "every author": catalog_directory treats a null author as no filter.
  IF p_tenant IS NULL OR p_user IS NULL OR p_user = '' THEN RETURN NULL; END IF;
  prior := public.blog_scope_clear();
  found := public.catalog_directory(p_tenant, p_user, NULL, 1) -> 'items' -> 0 -> 'author';
  PERFORM public.blog_scope_restore(prior);
  IF found IS NULL OR jsonb_typeof(found) <> 'object' OR coalesce(found ->> 'id', '') <> p_user OR coalesce(found ->> 'name', '') = '' THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('tenantId', p_tenant, 'id', found ->> 'id', 'name', found ->> 'name');
END $$;--> statement-breakpoint
-- Called only from the catalogue definers (as their owner); never by the app role directly.
REVOKE ALL ON FUNCTION public.catalog_public_author(uuid, text) FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE patch record; definition text := pg_get_functiondef('public.catalog_access(text,text,uuid)'::regprocedure);
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ($old$      result := metadata || jsonb_build_object('priceLabel',item.price_label,'hasCover',item.cover_file_id IS NOT NULL,$old$,
     $new$      result := metadata || jsonb_build_object('priceLabel',item.price_label,'hasCover',item.cover_file_id IS NOT NULL,
        'author', public.catalog_public_author(item.tenant_id, item.created_by),$new$)
  ) AS p(anchor, replacement) LOOP
    IF length(definition) - length(replace(definition, patch.anchor, '')) <> length(patch.anchor) THEN
      RAISE EXCEPTION 'catalog_access: expected one occurrence of %', patch.anchor;
    END IF;
    definition := replace(definition, patch.anchor, patch.replacement);
  END LOOP;
  EXECUTE definition;
END $$;--> statement-breakpoint
-- The landing reuses the author its metadata check already resolved, so the directory is read once per page.
DO $$
DECLARE patch record; definition text := pg_get_functiondef('public.catalog_landing(text)'::regprocedure);
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ($old$photo boolean := false; result jsonb; prior jsonb;$old$,
     $new$photo boolean := false; result jsonb; prior jsonb; meta jsonb;$new$),
    ($old$  IF public.catalog_access(p_slug, 'metadata') IS NULL THEN$old$,
     $new$  meta := public.catalog_access(p_slug, 'metadata');
  IF meta IS NULL THEN$new$),
    ($old$  RETURN result || jsonb_build_object('host', coalesce(host, ''));$old$,
     $new$  RETURN result || jsonb_build_object('host', coalesce(host, ''), 'author', meta -> 'author');$new$)
  ) AS p(anchor, replacement) LOOP
    IF length(definition) - length(replace(definition, patch.anchor, '')) <> length(patch.anchor) THEN
      RAISE EXCEPTION 'catalog_landing: expected one occurrence of %', patch.anchor;
    END IF;
    definition := replace(definition, patch.anchor, patch.replacement);
  END LOOP;
  EXECUTE definition;
END $$;
