-- A public article names its ministry also when the ministry has no published page: its name, and its logo only where Settings marks it public.
-- Placeholder number; renumbered at joining.
DO $$
BEGIN
  EXECUTE format($p$CREATE POLICY blog_public_ministry_name ON public.workspaces FOR SELECT TO %I
    USING (tenant_id = nullif(current_setting('app.blog_public_tenant', true), '')::uuid)$p$, current_user);
END $$;--> statement-breakpoint
CREATE FUNCTION public.blog_public_ministry(p_handle text, p_image boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.blog_scope_clear(); blog public.blog_settings; result jsonb; picture jsonb; facts jsonb; name text;
BEGIN
  blog := public.blog_scoped(p_handle);
  -- Only behind something already published under this address.
  IF blog.tenant_id IS NOT NULL AND EXISTS (SELECT FROM public.blog_posts p WHERE p.tenant_id = blog.tenant_id AND p.status = 'published' AND p.harvest_page) THEN
    picture := public.ministry_public_profile(blog.tenant_id, 'logo');
    IF p_image THEN
      result := picture;
    ELSE
      facts := public.ministry_public_profile(blog.tenant_id, NULL);
      PERFORM pg_catalog.set_config('app.blog_public_tenant', blog.tenant_id::text, true);
      SELECT w.name INTO name FROM public.workspaces w WHERE w.tenant_id = blog.tenant_id;
      name := coalesce(nullif(pg_catalog.btrim(facts->'fields'->>'name'), ''), name);
      IF name IS NOT NULL THEN result := pg_catalog.jsonb_build_object('name', name, 'picture', picture IS NOT NULL); END IF;
    END IF;
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.blog_public_ministry(text, boolean) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.blog_public_ministry(text, boolean) TO harvest_app;
