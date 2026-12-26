-- The guest page of a QR code or short link says whose it is: the ministry's name, and its public page's address when one is published.
-- Placeholder number; renumbered at joining. Same live-code rule as resolve_connect_landing; returns no id.
CREATE FUNCTION public.connect_landing_ministry(p_kind text, p_code text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE ministry uuid; name text; prior text;
BEGIN
  IF NOT coalesce((p_kind='qr' AND p_code ~ '^[a-f0-9]{32}$') OR (p_kind='short' AND p_code ~ '^[0-9A-HJKMNP-TV-Z]{12}$'),false) THEN RETURN NULL; END IF;
  PERFORM set_config('app.connect_resolve_code',p_code,true);
  SELECT x.tenant_id INTO ministry FROM public.campaign_response_links x
    WHERE (CASE WHEN p_kind='qr' THEN x.public_code=p_code ELSE x.short_code=p_code END)
      AND x.status='published' AND (x.expires_at IS NULL OR x.expires_at>clock_timestamp());
  PERFORM set_config('app.connect_resolve_code','',true);
  IF ministry IS NULL THEN RETURN NULL; END IF;
  prior := current_setting('app.tenant_id',true);
  PERFORM set_config('app.tenant_id',ministry::text,true);
  SELECT w.name INTO name FROM public.workspaces w WHERE w.tenant_id=ministry;
  PERFORM set_config('app.tenant_id',coalesce(prior,''),true);
  IF name IS NULL THEN RETURN NULL; END IF;
  RETURN pg_catalog.jsonb_build_object('name', name, 'handle', public.ministry_address(ministry));
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.connect_landing_ministry(text,text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.connect_landing_ministry(text,text) TO harvest_app;
--> statement-breakpoint
-- A hosted form's own uploaded logo and cover: the file of the version being served now, and only that file.
CREATE POLICY crm_form_picture ON public.files FOR SELECT TO CURRENT_USER
  USING (tenant_id = nullif(current_setting('app.crm_forms_tenant', true), '')::uuid AND id = nullif(current_setting('app.crm_form_picture', true), '')::uuid);--> statement-breakpoint
CREATE FUNCTION public.crm_form_public_picture(p_slug text, p_kind text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE form jsonb; file_id uuid; tenant uuid; result jsonb;
  prior_slug text := current_setting('app.crm_forms_slug', true); prior_tenant text := current_setting('app.crm_forms_tenant', true);
BEGIN
  IF p_kind NOT IN ('logo', 'cover') THEN RETURN NULL; END IF;
  form := public.crm_form_public_form(p_slug, 'peek', NULL);
  file_id := nullif(form->'definition'->>(p_kind || 'FileId'), '')::uuid;
  IF file_id IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.crm_forms_slug', p_slug, true);
  SELECT a.tenant_id INTO tenant FROM public.crm_form_addresses a WHERE a.slug = p_slug AND a.retired_at IS NULL AND a.version_id IS NOT NULL;
  IF tenant IS NOT NULL THEN
    PERFORM set_config('app.crm_forms_tenant', tenant::text, true);
    PERFORM set_config('app.crm_form_picture', file_id::text, true);
    SELECT pg_catalog.jsonb_build_object('key', f.key, 'name', f.name, 'mime', f.mime) INTO result FROM public.files f
      WHERE f.tenant_id = tenant AND f.id = file_id AND f.status = 'ready' AND NOT f.social_upload AND f.mime IN ('image/jpeg', 'image/png', 'image/webp');
    PERFORM set_config('app.crm_form_picture', '', true);
  END IF;
  PERFORM set_config('app.crm_forms_slug', coalesce(prior_slug, ''), true);
  PERFORM set_config('app.crm_forms_tenant', coalesce(prior_tenant, ''), true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.crm_form_public_picture(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.crm_form_public_picture(text, text) TO harvest_app;
