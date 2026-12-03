-- Creator and author pages (public, read only). A ministry's or creator's public page lists exactly what Discover lists for it: approved,
-- current, not suspended, and for courses and products the owner's opt-in and a still published, listed or public catalogue item. One helper
-- holds that rule for this migration's two readers, so a later change to the Discover rule (for example a Harvest takedown filter) patches
-- one place here. No table, column or grant on a table is added; both readers are SECURITY DEFINER and use only existing app.* flags
-- (app.discover_read, app.catalog_slug, and app.catalog_tenant inside catalog_discover_current), which the resets below already blank.
CREATE FUNCTION public.creator_visible_listings(p_tenant uuid) RETURNS SETOF public.discover_listings
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.* FROM public.discover_listings d
    JOIN public.discover_controls c ON (c.tenant_id, c.resource_type, c.resource_id) = (d.tenant_id, d.resource_type, d.resource_id)
    LEFT JOIN public.discover_ministry_standing s ON s.tenant_id = d.tenant_id
  WHERE d.tenant_id = p_tenant
    AND c.review_state = 'approved' AND c.reviewed_hash IS NOT NULL AND c.reviewed_hash = d.content_hash AND coalesce(s.suspended, false) = false
    AND (d.resource_type = 'community' OR (c.owner_opt_in AND public.catalog_discover_current(d.tenant_id, d.resource_id, d.resource_type, d.slug)))
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.creator_visible_listings(uuid) FROM PUBLIC;--> statement-breakpoint
-- One page of a creator's public listings, newest change first, with counts per type for the page's tabs. NULL when the ministry lists
-- nothing, so an unknown or empty ministry answers like a missing one. The cursor is the last row's (updated_at, id).
CREATE FUNCTION public.creator_listings(p_tenant uuid, p_type text, p_before_at timestamptz, p_before_id uuid, p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE lim integer := least(greatest(coalesce(p_limit, 24), 1), 48); result jsonb;
BEGIN
  IF p_type IS NOT NULL AND p_type NOT IN ('community','course','product') THEN RAISE EXCEPTION 'invalid type' USING ERRCODE = '22023'; END IF;
  IF (p_before_at IS NULL) <> (p_before_id IS NULL) THEN RAISE EXCEPTION 'invalid cursor' USING ERRCODE = '22023'; END IF;
  PERFORM public.community_definer_reset();
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM set_config('app.discover_read', 'on', true);
  WITH visible AS (SELECT * FROM public.creator_visible_listings(p_tenant)),
  candidates AS (
    SELECT v.* FROM visible v
    WHERE (p_type IS NULL OR v.resource_type = p_type)
      AND (p_before_at IS NULL OR (v.updated_at, v.resource_id) < (p_before_at, p_before_id))
    ORDER BY v.updated_at DESC, v.resource_id DESC LIMIT lim + 1
  ), page AS (SELECT * FROM candidates ORDER BY updated_at DESC, resource_id DESC LIMIT lim)
  SELECT CASE WHEN NOT EXISTS (SELECT FROM visible) THEN NULL ELSE jsonb_build_object(
    'hostName', (SELECT v.host_name FROM visible v ORDER BY v.updated_at DESC, v.resource_id DESC LIMIT 1),
    'counts', jsonb_build_object(
      'community', (SELECT count(*) FROM visible v WHERE v.resource_type = 'community'),
      'course', (SELECT count(*) FROM visible v WHERE v.resource_type = 'course'),
      'product', (SELECT count(*) FROM visible v WHERE v.resource_type = 'product')),
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('type', x.resource_type, 'id', x.resource_id, 'slug', x.slug, 'name', x.name,
        'summary', coalesce(x.summary, x.tagline), 'hostName', x.host_name, 'category', x.category, 'language', x.language, 'audience', x.audience,
        'free', x.is_free, 'pricing', x.pricing, 'admission', CASE WHEN x.resource_type = 'community' THEN to_jsonb(x.admission) ELSE NULL END,
        'updatedAt', x.updated_at) ORDER BY x.updated_at DESC, x.resource_id DESC) FROM page x), '[]'::jsonb),
    'more', (SELECT count(*) FROM candidates) > lim) END
  INTO result;
  PERFORM public.community_definer_reset();
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.creator_listings(uuid,text,timestamptz,uuid,integer) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.creator_listings(uuid,text,timestamptz,uuid,integer) TO harvest_app;--> statement-breakpoint
-- "More from this creator" under one course or product: the same public listings of the item's ministry, without the item itself. Only an
-- item anyone may open by its link (published; listed, unlisted or public) answers; a draft, archived, hidden or members-only item answers
-- NULL like an unknown slug, so the page never reveals which ministry owns a private item.
CREATE FUNCTION public.catalog_more_from_creator(p_slug text, p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE lim integer := least(greatest(coalesce(p_limit, 6), 1), 12); item_tenant uuid; item_id uuid; result jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM set_config('app.catalog_slug', coalesce(p_slug, ''), true);
  SELECT i.tenant_id, i.id INTO item_tenant, item_id FROM public.catalog_items i
    WHERE i.slug = p_slug AND i.state = 'published' AND i.visibility IN ('listed','unlisted','public');
  PERFORM set_config('app.catalog_slug', '', true);
  IF item_tenant IS NOT NULL THEN
    PERFORM set_config('app.discover_read', 'on', true);
    SELECT jsonb_build_object('items', coalesce(jsonb_agg(jsonb_build_object('type', x.resource_type, 'id', x.resource_id, 'slug', x.slug, 'name', x.name,
        'summary', coalesce(x.summary, x.tagline), 'hostName', x.host_name, 'category', x.category, 'language', x.language, 'audience', x.audience,
        'free', x.is_free, 'pricing', x.pricing, 'admission', CASE WHEN x.resource_type = 'community' THEN to_jsonb(x.admission) ELSE NULL END,
        'updatedAt', x.updated_at) ORDER BY x.updated_at DESC, x.resource_id DESC), '[]'::jsonb))
    INTO result
    FROM (SELECT v.* FROM public.creator_visible_listings(item_tenant) v WHERE v.resource_id <> item_id
      ORDER BY v.updated_at DESC, v.resource_id DESC LIMIT lim) x;
  END IF;
  PERFORM public.community_definer_reset();
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_more_from_creator(text,integer) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_more_from_creator(text,integer) TO harvest_app;
