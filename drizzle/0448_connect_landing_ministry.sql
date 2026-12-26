-- Placeholder number; renumbered at joining.
-- A QR or short link's page names the ministry it belongs to, and links to its public page where that is published. Same live-link checks as the
-- landing's community (0153), and nothing for a ministry that is closing or that Harvest has suspended. The name and the page's handle leave the server, never an id.
DO $$
BEGIN
  EXECUTE format($p$CREATE POLICY connect_landing_ministry_name ON public.workspaces FOR SELECT TO %I
    USING (tenant_id = nullif(current_setting('app.connect_ministry_tenant', true), '')::uuid)$p$, current_user);
END $$;--> statement-breakpoint
CREATE FUNCTION public.resolve_connect_landing_ministry(p_kind text, p_code text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE l record; live boolean; name text; handle text; facts jsonb; suspended boolean; discover text := coalesce(current_setting('app.discover_read', true), ''); prior text := coalesce(current_setting('app.bio_tenant', true), '');
BEGIN
  IF NOT coalesce((p_kind='qr' AND p_code ~ '^[a-f0-9]{32}$') OR (p_kind='short' AND p_code ~ '^[0-9A-HJKMNP-TV-Z]{12}$'),false) THEN RETURN NULL; END IF;
  PERFORM set_config('app.connect_resolve_code',p_code,true);
  SELECT x.tenant_id,x.id,x.campaign_id INTO l FROM public.campaign_response_links x
    WHERE (CASE WHEN p_kind='qr' THEN x.public_code=p_code ELSE x.short_code=p_code END)
      AND x.status='published' AND (x.expires_at IS NULL OR x.expires_at>clock_timestamp());
  PERFORM set_config('app.connect_resolve_code','',true);
  IF l.id IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.connect_resolve_tenant',l.tenant_id::text,true);
  PERFORM set_config('app.connect_landing_link',l.id::text,true);
  SELECT x.archived_at IS NULL INTO live FROM public.campaigns x WHERE x.tenant_id=l.tenant_id AND x.id=l.campaign_id;
  PERFORM set_config('app.connect_resolve_tenant','',true);
  PERFORM set_config('app.connect_landing_link','',true);
  IF live IS NOT TRUE OR public.ministry_closing(l.tenant_id) THEN RETURN NULL; END IF;
  PERFORM set_config('app.discover_read','on',true);
  suspended := EXISTS (SELECT FROM public.discover_ministry_standing d WHERE d.tenant_id = l.tenant_id AND d.suspended);
  PERFORM set_config('app.discover_read', discover, true);
  IF suspended THEN RETURN NULL; END IF;
  facts := public.ministry_public_profile(l.tenant_id, NULL);
  PERFORM set_config('app.connect_ministry_tenant', l.tenant_id::text, true);
  SELECT w.name INTO name FROM public.workspaces w WHERE w.tenant_id = l.tenant_id;
  PERFORM set_config('app.connect_ministry_tenant', '', true);
  name := coalesce(nullif(btrim(facts->'fields'->>'name'), ''), name);
  PERFORM set_config('app.bio_tenant', l.tenant_id::text, true);
  SELECT b.handle INTO handle FROM public.bio_pages b WHERE b.tenant_id = l.tenant_id AND b.status = 'published';
  PERFORM set_config('app.bio_tenant', prior, true);
  IF name IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('name', name, 'handle', handle);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.resolve_connect_landing_ministry(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.resolve_connect_landing_ministry(text, text) TO harvest_app;
