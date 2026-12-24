-- The ministry's public page behind a hosted form, for the form's thank-you screen. It answers only while that form is itself served (the same checks as
-- the form), and only when the ministry's page is published and not unlisted; anything else is the same NULL, so it says nothing about a ministry.
CREATE FUNCTION public.crm_form_public_ministry_scoped(p_slug text) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid; page record; kind text;
BEGIN
  IF public.crm_form_public_form(p_slug, 'peek', NULL) IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.crm_forms_slug', p_slug, true);
  SELECT a.tenant_id INTO tenant FROM public.crm_form_addresses a WHERE a.slug = p_slug AND a.retired_at IS NULL AND a.version_id IS NOT NULL;
  IF tenant IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.bio_tenant', tenant::text, true);
  PERFORM set_config('app.tenant_id', tenant::text, true);
  PERFORM set_config('app.community_definer_tenant', tenant::text, true);
  SELECT b.handle INTO page FROM public.bio_pages b WHERE b.tenant_id = tenant AND b.status = 'published' AND b.visibility = 'public';
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT w.audience INTO kind FROM public.workspaces w WHERE w.tenant_id = tenant;
  RETURN jsonb_build_object('handle', page.handle, 'kind', kind);
END $$;
REVOKE ALL ON FUNCTION public.crm_form_public_ministry_scoped(text) FROM PUBLIC, harvest_app;
--> statement-breakpoint
CREATE FUNCTION public.crm_form_public_ministry(p_slug text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.bio_scope_clear(false); result jsonb;
  prior_slug text := current_setting('app.crm_forms_slug', true);
BEGIN
  result := public.crm_form_public_ministry_scoped(p_slug);
  PERFORM set_config('app.crm_forms_slug', coalesce(prior_slug, ''), true);
  PERFORM public.bio_scope_restore(prior);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.crm_form_public_ministry(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.crm_form_public_ministry(text) TO harvest_app;
