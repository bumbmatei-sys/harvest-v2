-- A signed-in buyer or community member can use this read without a ministry staff role.
CREATE FUNCTION public.store_your_access(p_tenant uuid, p_page integer, p_downloads_page integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
  prior_catalog_tenant text := coalesce(current_setting('app.catalog_tenant', true), '');
  prior_community_definer_tenant text := coalesce(current_setting('app.community_definer_tenant', true), '');
BEGIN
  -- Rejected arguments leave the caller's scope untouched.
  IF actor IS NULL OR p_tenant IS NULL OR p_page IS NULL OR p_downloads_page IS NULL
    OR p_page NOT BETWEEN 1 AND 100000 OR p_downloads_page NOT BETWEEN 1 AND 100000 THEN RETURN NULL; END IF;
  PERFORM set_config('app.catalog_tenant', '', true);
  PERFORM set_config('app.community_definer_tenant', '', true);
  PERFORM set_config('app.catalog_tenant', p_tenant::text, true);
  PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
  WITH joined_catalog AS MATERIALIZED (
    SELECT i.id, i.slug, i.title, CASE WHEN i.kind = 'course' THEN 'course' ELSE 'product' END AS kind,
      i.cover_file_id IS NOT NULL AS "hasCover", min(e.valid_from) AS "joinedAt"
    FROM public.entitlements e JOIN public.catalog_items i ON i.tenant_id = e.tenant_id AND i.id = e.catalog_item_id
    WHERE e.tenant_id = p_tenant AND e.user_id = actor AND e.revoked_at IS NULL
      AND e.valid_from <= now() AND (e.valid_until IS NULL OR e.valid_until > now())
      AND i.state = 'published'
      AND (i.visibility IN ('listed', 'unlisted', 'public') OR (i.visibility IN ('hidden', 'community') AND EXISTS (
        SELECT FROM public.community_product_links l
        JOIN public.communities c ON c.tenant_id = l.tenant_id AND c.id = l.community_id AND c.status = 'published'
        WHERE l.tenant_id = p_tenant AND l.item_id = i.id AND public.community_can_read(l.tenant_id, l.community_id))))
    GROUP BY i.id, i.slug, i.title, i.kind, i.cover_file_id
  ), joined AS (
    SELECT * FROM joined_catalog
    UNION ALL
    SELECT c.id, c.slug, c.name, 'community', c.picture_file_id IS NOT NULL, coalesce(m.joined_at, m.created_at)
    FROM public.community_memberships m JOIN public.communities c ON c.tenant_id = m.tenant_id AND c.id = m.community_id
    WHERE m.tenant_id = p_tenant AND m.user_id = actor AND c.status = 'published'
      AND public.community_can_read(m.tenant_id, m.community_id)
  ), downloads AS (
    SELECT c.id AS "productId", c.slug AS "productSlug", c.title AS "productTitle", f.id AS "fileId", f.name, l.position
    FROM joined_catalog c JOIN public.catalog_files l ON l.tenant_id = p_tenant AND l.item_id = c.id
    JOIN public.files f ON f.tenant_id = l.tenant_id AND f.id = l.file_id
    WHERE c.kind = 'product' AND f.visibility = 'private' AND f.status = 'ready'
    ORDER BY c.id, l.position, f.id OFFSET (p_downloads_page - 1) * 50 LIMIT 51
  )
  SELECT jsonb_build_object(
    'items', coalesce((SELECT jsonb_agg(j ORDER BY j."joinedAt" DESC, j.kind, j.id)
      FROM (SELECT * FROM joined ORDER BY "joinedAt" DESC, kind, id OFFSET (p_page - 1) * 50 LIMIT 51) j), '[]'::jsonb),
    'downloads', coalesce((SELECT jsonb_agg(to_jsonb(d) - 'position' ORDER BY d."productId", d.position, d."fileId") FROM downloads d), '[]'::jsonb)
  ) INTO result;
  PERFORM set_config('app.catalog_tenant', prior_catalog_tenant, true);
  PERFORM set_config('app.community_definer_tenant', prior_community_definer_tenant, true);
  RETURN result;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.store_your_access(uuid, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.store_your_access(uuid, integer, integer) TO harvest_app;
