ALTER TABLE "user_profiles" ADD COLUMN "photo" "bytea";--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "photo_mime" text;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "photo_hash" text;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profile_photo" CHECK (("user_profiles"."photo" is null and "user_profiles"."photo_mime" is null and "user_profiles"."photo_hash" is null)
    or ("user_profiles"."photo" is not null and "user_profiles"."photo_mime" = 'image/webp' and "user_profiles"."photo_hash" ~ '^[0-9a-f]{64}$' and octet_length("user_profiles"."photo") between 1 and 262144));--> statement-breakpoint
-- The photo bytes are written by the app role but never selected by it; the two small descriptors stay readable like the rest of the profile (0238, 0242, 0259).
GRANT SELECT (photo_mime, photo_hash) ON public.user_profiles TO harvest_app;
--> statement-breakpoint
-- The definer below sees only the two people's membership rows, through these policies keyed to settings it alone sets. harvest_app is excluded.
CREATE POLICY user_photo_share ON public.workspace_members FOR SELECT TO PUBLIC
  USING (current_user <> 'harvest_app' AND user_id IN (nullif(current_setting('app.photo_viewer', true), ''), nullif(current_setting('app.photo_owner', true), '')));
--> statement-breakpoint
CREATE POLICY user_photo_share ON public.community_memberships FOR SELECT TO PUBLIC
  USING (current_user <> 'harvest_app' AND user_id IN (nullif(current_setting('app.photo_viewer', true), ''), nullif(current_setting('app.photo_owner', true), '')));
--> statement-breakpoint
CREATE POLICY user_photo_read ON public.user_profiles FOR SELECT TO PUBLIC
  USING (current_user <> 'harvest_app' AND user_id = nullif(current_setting('app.photo_owner', true), ''));
--> statement-breakpoint
-- Serves one person's photo to the person and to anyone who shares a ministry or an active community with them. Other callers get no row.
CREATE FUNCTION public.user_photo_read(p_owner text) RETURNS TABLE (mime text, bytes bytea) LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); shared boolean;
BEGIN
  IF actor IS NULL OR p_owner IS NULL THEN RETURN; END IF;
  shared := actor = p_owner;
  IF NOT shared THEN
    PERFORM set_config('app.photo_viewer', actor, true);
    PERFORM set_config('app.photo_owner', p_owner, true);
    shared := EXISTS (SELECT 1 FROM public.workspace_members a JOIN public.workspace_members b ON b.tenant_id = a.tenant_id WHERE a.user_id = actor AND b.user_id = p_owner)
      OR EXISTS (SELECT 1 FROM public.community_memberships a JOIN public.community_memberships b ON b.tenant_id = a.tenant_id AND b.community_id = a.community_id
        WHERE a.user_id = actor AND a.status = 'active' AND b.user_id = p_owner AND b.status = 'active');
    PERFORM set_config('app.photo_viewer', '', true);
    PERFORM set_config('app.photo_owner', '', true);
  END IF;
  IF NOT shared THEN RETURN; END IF;
  PERFORM set_config('app.photo_owner', p_owner, true);
  RETURN QUERY SELECT p.photo_mime, p.photo FROM public.user_profiles p WHERE p.user_id = p_owner AND p.photo IS NOT NULL;
  PERFORM set_config('app.photo_owner', '', true);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.user_photo_read(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.user_photo_read(text) TO harvest_app;
--> statement-breakpoint
-- The policies above read app.photo_viewer and app.photo_owner, so every scope reset that clears the definer flags must clear them too (as 0246 did for
-- app.access_target): blog_scope_clear, account_self_reset and community_definer_reset. The anchor must match exactly once in each definition.
DO $reset$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.access_target') || ',';
  addition constant text := quote_literal('app.photo_viewer') || ',' || quote_literal('app.photo_owner') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_catalog.pg_get_functiondef(signature::regprocedure);
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
      RAISE EXCEPTION 'expected one access_target anchor in %', signature;
    END IF;
    EXECUTE pg_catalog.replace(definition, anchor, anchor || addition);
  END LOOP;
END
$reset$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.blog_scope_clear() FROM PUBLIC, harvest_app;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.account_self_reset() FROM PUBLIC, harvest_app;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_definer_reset() FROM PUBLIC, harvest_app;
