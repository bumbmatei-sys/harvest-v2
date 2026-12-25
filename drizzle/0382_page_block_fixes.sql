-- Page blocks, small fixes. (1) A chosen date of a repeating event that is over or was cancelled stands for the series' next listed date: in the editor
-- ("was" now holds cancelled dates too) and on the public page (bio_public_event_follow). (2) An article card on a page or in the list names its writer
-- only with that person's own yes for articles (0361), the same rule as the article itself. No table or column changes.
CREATE OR REPLACE FUNCTION public.bio_listed_events(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior text := coalesce(current_setting('app.events_tenant', true), ''); result jsonb := '[]'::jsonb;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR NOT EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor AND public.bio_role_can(public.access_role(m.tenant_id, m.user_id, 'website', m.role_id))) THEN RETURN result; END IF;
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('slug', q.slug, 'title', q.title, 'startsAt', q.starts_at, 'timeZone', q.time_zone, 'online', q.online,
      'location', CASE WHEN q.online OR NOT q.show_location THEN NULL ELSE q.location END)
      || CASE WHEN q.series_json IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('repeats', q.series_json ->> 'repeats', 'was', q.was) END ORDER BY q.starts_at, q.slug), '[]'::jsonb) INTO result
  FROM (SELECT p.slug, e.title, e.starts_at, e.time_zone, p.online, p.show_location, e.location, public.events_public_series(e) AS series_json,
      (SELECT coalesce(jsonb_agg(w.slug), '[]'::jsonb) FROM (SELECT op.slug FROM public.events o JOIN public.event_public_pages op ON op.tenant_id = o.tenant_id AND op.event_id = o.id AND op.listed
        WHERE o.tenant_id = e.tenant_id AND o.series_root = e.series_root AND (o.ends_at <= clock_timestamp() OR o.status = 'cancelled') ORDER BY o.starts_at DESC LIMIT 60) w) AS was
    FROM public.event_public_pages p JOIN public.events e ON e.tenant_id = p.tenant_id AND e.id = p.event_id
    WHERE p.tenant_id = p_tenant AND p.listed AND e.status = 'published' AND e.ends_at > clock_timestamp()
      AND (e.series_root IS NULL OR NOT EXISTS (SELECT FROM public.events o JOIN public.event_public_pages op ON op.tenant_id = o.tenant_id AND op.event_id = o.id AND op.listed
        WHERE o.tenant_id = e.tenant_id AND o.series_root = e.series_root AND o.status = 'published' AND o.ends_at > clock_timestamp() AND (o.starts_at, o.id) < (e.starts_at, e.id)))
    ORDER BY e.starts_at, p.slug LIMIT 50) q;
  PERFORM set_config('app.events_tenant', prior, true);
  RETURN result;
END $$;--> statement-breakpoint
CREATE FUNCTION public.bio_public_event_follow(p_handle text, p_slugs text[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.bio_scope_clear(false); prior_events text := coalesce(current_setting('app.events_tenant', true), '');
  page public.bio_pages; result jsonb := '{}'::jsonb;
BEGIN
  IF public.valid_bio_handle(p_handle) IS TRUE AND coalesce(cardinality(p_slugs), 0) <= 60 THEN
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT * INTO page FROM public.bio_pages WHERE handle = p_handle AND status = 'published';
    IF FOUND THEN
      PERFORM set_config('app.events_tenant', page.tenant_id::text, true);
      SELECT coalesce(jsonb_object_agg(p.slug, next.slug), '{}'::jsonb) INTO result
        FROM public.event_public_pages p JOIN public.events e ON e.tenant_id = p.tenant_id AND e.id = p.event_id
        CROSS JOIN LATERAL (SELECT op.slug FROM public.events o JOIN public.event_public_pages op ON op.tenant_id = o.tenant_id AND op.event_id = o.id AND op.listed
          WHERE o.tenant_id = e.tenant_id AND o.series_root = e.series_root AND o.status = 'published' AND o.ends_at > clock_timestamp() ORDER BY o.starts_at, o.id LIMIT 1) next
        WHERE p.tenant_id = page.tenant_id AND p.listed AND p.slug = ANY (p_slugs) AND e.series_root IS NOT NULL AND e.published_at IS NOT NULL;
    END IF;
  END IF;
  PERFORM public.bio_scope_restore(prior);
  PERFORM set_config('app.events_tenant', prior_events, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.bio_public_event_follow(text, text[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.bio_public_event_follow(text, text[]) TO harvest_app;--> statement-breakpoint
-- The writers of these published articles of one blog, by article address: only those with their own yes for articles, while still an owner or admin.
CREATE FUNCTION public.blog_public_writers(p_handle text, p_slugs text[]) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.blog_scope_clear(); blog public.blog_settings; result jsonb := '{}'::jsonb;
BEGIN
  blog := public.blog_scoped(p_handle);
  IF blog.tenant_id IS NOT NULL AND coalesce(cardinality(p_slugs), 0) <= 60 THEN
    PERFORM pg_catalog.set_config('app.author_read', 'on', true);
    SELECT coalesce(pg_catalog.jsonb_object_agg(p.slug, u.name), '{}'::jsonb) INTO result
      FROM public.blog_posts p
      JOIN public.workspace_authors a ON a.tenant_id = p.tenant_id AND a.user_id = p.created_by AND a.articles
      JOIN public.workspace_members m ON m.tenant_id = a.tenant_id AND m.user_id = a.user_id
      JOIN public.users u ON u.id = a.user_id
      WHERE p.tenant_id = blog.tenant_id AND p.status = 'published' AND p.harvest_page AND p.slug = ANY (p_slugs)
        AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin') AND pg_catalog.length(pg_catalog.btrim(u.name)) > 0;
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.blog_public_writers(text, text[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.blog_public_writers(text, text[]) TO harvest_app;
