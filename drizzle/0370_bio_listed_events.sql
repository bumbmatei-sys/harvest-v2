-- The page editor's list of events a visitor could see (the Events block): published, listed and not over, for someone who may edit the page. A repeating
-- series is one entry, at its next date, as on the public list (0328); "was" holds its listed dates already over, so an earlier choice is still found.
-- The public page itself reads them through ministry_public_events. No table or column changes.
CREATE FUNCTION public.bio_listed_events(p_tenant uuid) RETURNS jsonb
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
        WHERE o.tenant_id = e.tenant_id AND o.series_root = e.series_root AND o.ends_at <= clock_timestamp() ORDER BY o.starts_at DESC LIMIT 60) w) AS was
    FROM public.event_public_pages p JOIN public.events e ON e.tenant_id = p.tenant_id AND e.id = p.event_id
    WHERE p.tenant_id = p_tenant AND p.listed AND e.status = 'published' AND e.ends_at > clock_timestamp()
      AND (e.series_root IS NULL OR NOT EXISTS (SELECT FROM public.events o JOIN public.event_public_pages op ON op.tenant_id = o.tenant_id AND op.event_id = o.id AND op.listed
        WHERE o.tenant_id = e.tenant_id AND o.series_root = e.series_root AND o.status = 'published' AND o.ends_at > clock_timestamp() AND (o.starts_at, o.id) < (e.starts_at, e.id)))
    ORDER BY e.starts_at, p.slug LIMIT 50) q;
  PERFORM set_config('app.events_tenant', prior, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.bio_listed_events(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.bio_listed_events(uuid) TO harvest_app;
