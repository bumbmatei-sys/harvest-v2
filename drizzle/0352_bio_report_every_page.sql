-- Every published public page carries a Report link (founder drawings, 24 Dec 2026), so a report no longer needs a Ways to give block on the page.
-- Same function, same rate limit and same grants; only that condition is gone.
CREATE OR REPLACE FUNCTION public.bio_report_giving(p_handle text, p_reason text, p_note text, p_visitor text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.bio_scope_clear(false); page public.bio_pages; result text := 'not_found';
BEGIN
  IF public.valid_bio_handle(p_handle) IS TRUE AND length(coalesce(p_note, '')) <= 500 THEN
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT * INTO page FROM public.bio_pages WHERE handle = p_handle AND status = 'published';
    IF FOUND THEN
      result := public.giving_report_record(page.tenant_id, 'bio', p_handle, p_reason, p_note, p_visitor);
    END IF;
  END IF;
  PERFORM public.bio_scope_restore(prior);
  RETURN result;
END $$;
