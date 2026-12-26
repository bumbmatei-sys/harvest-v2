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
