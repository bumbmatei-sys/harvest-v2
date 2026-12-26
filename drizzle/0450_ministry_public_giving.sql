-- The ways to give of a ministry's published page, with or without a Give block on it: what the give page lists and what decides whether the public page
-- offers Give at all. Only the switched-on ways, none while staff hide them. bio_public_giving stays as it is: it decides what the block itself shows.
CREATE FUNCTION public.ministry_public_giving(p_handle text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.bio_scope_clear(false); page public.bio_pages; result jsonb;
BEGIN
  IF public.valid_bio_handle(p_handle) IS TRUE THEN
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT * INTO page FROM public.bio_pages WHERE handle = p_handle AND status = 'published';
    IF FOUND THEN
      result := public.giving_public_methods(page.tenant_id);
    END IF;
  END IF;
  PERFORM public.bio_scope_restore(prior);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.ministry_public_giving(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.ministry_public_giving(text) TO harvest_app;
