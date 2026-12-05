-- Existing rows receive the migration timestamp. Subsequent profile saves preserve this value.
ALTER TABLE "ministry_locations" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
-- Keep the existing published location projection when the table gains internal metadata.
CREATE OR REPLACE FUNCTION public.ministry_public_profile(p_tenant uuid, p_image text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb;
DECLARE result jsonb;
DECLARE file_id uuid;
BEGIN
  IF p_image IS NOT NULL AND p_image NOT IN ('logo','cover') THEN RETURN NULL; END IF;
  prior := public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  INSERT INTO public.ministry_profile_read_grants VALUES (pg_backend_pid(), pg_current_xact_id()::text, p_tenant, NULL);
  IF p_image IS NULL THEN
    SELECT jsonb_build_object(
      'fields', coalesce((SELECT jsonb_object_agg(field, CASE WHEN field IN ('logo','cover') THEN 'true'::jsonb ELSE value END)
        FROM public.ministry_profile_fields WHERE tenant_id = p_tenant), '{}'::jsonb),
      'locations', coalesce((SELECT jsonb_agg(to_jsonb(l) - 'tenant_id' - 'visibility' - 'created_at' ORDER BY l.is_primary DESC, l.name, l.id)
        FROM public.ministry_locations l WHERE l.tenant_id = p_tenant), '[]'::jsonb))
    INTO result FROM public.ministry_profiles p WHERE p.tenant_id = p_tenant AND p.published;
  ELSE
    SELECT (value #>> '{}')::uuid INTO file_id FROM public.ministry_profile_fields WHERE tenant_id = p_tenant AND field = p_image;
    IF file_id IS NOT NULL THEN
      UPDATE public.ministry_profile_read_grants SET asset_id = file_id WHERE backend = pg_backend_pid();
      SELECT jsonb_build_object('key', f.key, 'name', f.name, 'mime', f.mime) INTO result
      FROM public.files f WHERE f.id = file_id AND f.tenant_id = p_tenant AND f.status = 'ready' AND f.visibility = 'private'
        AND NOT f.social_upload AND f.mime IN ('image/jpeg','image/png','image/webp');
    END IF;
  END IF;
  DELETE FROM public.ministry_profile_read_grants WHERE backend = pg_backend_pid();
  PERFORM public.blog_scope_restore(prior);
  RETURN result;
END $$;
