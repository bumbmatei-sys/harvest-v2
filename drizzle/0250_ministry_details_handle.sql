ALTER TABLE "bio_pages" ADD COLUMN "handle_locked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE public.bio_pages ADD COLUMN profile_logo_id uuid, ADD COLUMN profile_cover_id uuid;
-- Temporary migration-owner policies under forced RLS. Never copy private profile fields.
CREATE POLICY header_copy ON public.bio_pages TO CURRENT_USER USING (true) WITH CHECK (true);
CREATE POLICY header_copy ON public.ministry_profile_fields FOR SELECT TO CURRENT_USER USING (visibility='public');
CREATE POLICY header_copy ON public.audit_logs FOR SELECT TO CURRENT_USER USING (action='bio.publish');
UPDATE public.bio_pages b SET handle_locked=true WHERE status='published' OR EXISTS (
  SELECT FROM public.audit_logs a WHERE a.tenant_id=b.tenant_id AND a.action='bio.publish' AND a.target_id=b.id::text
);
WITH facts AS (
  SELECT tenant_id,jsonb_object_agg(field,value) f FROM public.ministry_profile_fields
  WHERE visibility='public' GROUP BY tenant_id
)
UPDATE public.bio_pages b SET
  draft=b.draft ||
    CASE WHEN coalesce(btrim(draft->>'name'),'')='' AND f ? 'name' THEN jsonb_build_object('name',f->>'name') ELSE '{}'::jsonb END ||
    CASE WHEN coalesce(btrim(draft->>'bio'),'')='' AND coalesce(btrim(draft->>'subtitle'),'')='' AND f ? 'description'
      THEN jsonb_build_object('bio',left(regexp_replace(f->>'description','[[:space:]]+',' ','g'),500)) ELSE '{}'::jsonb END ||
    CASE WHEN coalesce(draft->'socials','[]')='[]' AND f ? 'socialLinks' THEN jsonb_build_object('socials',
      (SELECT coalesce(jsonb_agg(jsonb_build_object('network',network,'url',url)),'[]') FROM (
        SELECT DISTINCT ON (lower(link->>'label')) lower(link->>'label') network,link->>'url' url
        FROM jsonb_array_elements(f->'socialLinks') link WHERE lower(link->>'label') IN
          ('instagram','facebook','youtube','x','tiktok','linkedin','threads','whatsapp','podcast','website')
        ORDER BY lower(link->>'label'),link->>'url' LIMIT 8) links)) ELSE '{}'::jsonb END,
  profile_logo_id=CASE WHEN photo_file_id IS NULL THEN (f->>'logo')::uuid END,
  profile_cover_id=CASE WHEN cover_file_id IS NULL THEN (f->>'cover')::uuid END
FROM facts WHERE b.tenant_id=facts.tenant_id;
DROP POLICY header_copy ON public.bio_pages;
DROP POLICY header_copy ON public.ministry_profile_fields;
DROP POLICY header_copy ON public.audit_logs;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.bio_guard_page() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (OLD.status='published' OR OLD.handle_locked) AND NEW.handle IS DISTINCT FROM OLD.handle THEN
    RAISE EXCEPTION 'published handle is locked' USING ERRCODE='23514';
  END IF;
  NEW.handle_locked := OLD.handle_locked OR NEW.status='published';
  IF NEW.photo_file_id IS NOT NULL THEN NEW.profile_logo_id := NULL; END IF;
  IF NEW.cover_file_id IS NOT NULL THEN NEW.profile_cover_id := NULL; END IF;
  IF (NEW.tenant_id, NEW.id) IS DISTINCT FROM (OLD.tenant_id, OLD.id) THEN RAISE EXCEPTION 'link in bio identity is immutable' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
-- Website managers can edit public facts. Old staff and members-only fields stay outside this grant.
DO $$
DECLARE tbl text; scope text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['ministry_profiles','ministry_profile_fields','ministry_locations'] LOOP
    scope := $p$public.ministry_profile_role(tenant_id)='collaborator' AND public.access_role(tenant_id,
      nullif(current_setting('app.user_id',true),''),'website','collaborator')='admin'$p$;
    IF tbl <> 'ministry_profiles' THEN scope := scope || ' AND visibility=''public'''; END IF;
    IF tbl='ministry_profile_fields' THEN scope := scope || ' AND field NOT IN (''email'',''phone'',''logo'',''cover'')'; END IF;
    EXECUTE format('CREATE POLICY bio_details ON public.%I TO harvest_app USING (%s) WITH CHECK (%s)',tbl,scope,scope);
  END LOOP;
END $$;
CREATE POLICY protect_profile ON public.ministry_profiles AS RESTRICTIVE FOR DELETE TO harvest_app
 USING (public.ministry_profile_role(tenant_id) IN ('owner','admin'));
--> statement-breakpoint
-- Resolve only published addresses. Never return draft IDs, private event rows or giving data.
CREATE POLICY address_giving ON public.fundraising_pages FOR SELECT TO CURRENT_USER
 USING (tenant_id=nullif(current_setting('app.bio_tenant',true),'')::uuid);
CREATE FUNCTION public.ministry_address(p_tenant uuid, p_handle text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE prior jsonb := public.bio_scope_clear(false); result text; ministry uuid;
BEGIN
  IF p_handle IS NULL THEN
    PERFORM set_config('app.bio_tenant',p_tenant::text,true);
    SELECT handle INTO result FROM public.bio_pages WHERE tenant_id=p_tenant AND status='published';
  ELSIF p_tenant IS NULL AND public.valid_bio_handle(p_handle) THEN
    PERFORM set_config('app.bio_handle',p_handle,true);
    SELECT tenant_id INTO ministry FROM public.bio_pages WHERE handle=p_handle AND status='published';
    PERFORM set_config('app.bio_tenant',coalesce(ministry::text,''),true);
    SELECT slug INTO result FROM public.fundraising_pages WHERE tenant_id=ministry
      AND public.give_public_page(slug) IS NOT NULL ORDER BY updated_at DESC,slug LIMIT 1;
  END IF;
  PERFORM public.bio_scope_restore(prior);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.ministry_address(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ministry_address(uuid,text) TO harvest_app;
--> statement-breakpoint
-- The old profile file store has a different key layout. Resolve only the copied reference,
-- and only while it remains the public, ready image of this published ministry.
CREATE POLICY header_reference ON public.ministry_profile_fields FOR SELECT TO CURRENT_USER
 USING (tenant_id=nullif(current_setting('app.bio_tenant',true),'')::uuid AND visibility='public' AND field IN ('logo','cover'));
CREATE FUNCTION public.ministry_bio_facts(p_handle text, p_image text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE prior jsonb := public.bio_scope_clear(false); b public.bio_pages; result jsonb; logo boolean; cover boolean;
BEGIN
  PERFORM set_config('app.bio_handle',p_handle,true);
  SELECT * INTO b FROM public.bio_pages WHERE handle=p_handle AND status='published';
  IF FOUND THEN
    PERFORM set_config('app.bio_tenant',b.tenant_id::text,true);
    SELECT EXISTS (SELECT FROM public.ministry_profile_fields WHERE tenant_id=b.tenant_id AND field='logo'
      AND visibility='public' AND value=to_jsonb(b.profile_logo_id)) INTO logo;
    SELECT EXISTS (SELECT FROM public.ministry_profile_fields WHERE tenant_id=b.tenant_id AND field='cover'
      AND visibility='public' AND value=to_jsonb(b.profile_cover_id)) INTO cover;
    IF p_image IS NULL THEN
      result := public.ministry_public_profile(b.tenant_id,NULL);
      IF result IS NOT NULL THEN
        result := jsonb_build_object('fields',(result->'fields') - ARRAY['logo','cover','socialLinks','name']::text[],
          'locations',result->'locations','logo',logo,'cover',cover);
      END IF;
    ELSIF (p_image='logo' AND logo) OR (p_image='cover' AND cover) THEN
      result := public.ministry_public_profile(b.tenant_id,p_image);
    END IF;
  END IF;
  PERFORM public.bio_scope_restore(prior);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.ministry_bio_facts(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ministry_bio_facts(text,text) TO harvest_app;
--> statement-breakpoint
-- Only an owner may write, hide or remove either contact, regardless of the client.
CREATE OR REPLACE FUNCTION public.ministry_profile_contact_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user = 'harvest_app' AND
     ((TG_OP <> 'INSERT' AND OLD.field IN ('email','phone')) OR (TG_OP <> 'DELETE' AND NEW.field IN ('email','phone')))
     AND public.ministry_profile_role(coalesce(NEW.tenant_id, OLD.tenant_id)) IS DISTINCT FROM 'owner'
  THEN RAISE insufficient_privilege; END IF;
  RETURN coalesce(NEW, OLD);
END $$;
CREATE TRIGGER ministry_profile_contact_delete BEFORE DELETE ON public.ministry_profile_fields
  FOR EACH ROW EXECUTE FUNCTION public.ministry_profile_contact_guard();
--> statement-breakpoint
-- Also enforce visibility when the function owner bypasses RLS.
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
        FROM public.ministry_profile_fields WHERE tenant_id = p_tenant AND visibility = 'public'), '{}'::jsonb),
      'locations', coalesce((SELECT jsonb_agg(to_jsonb(l) - 'tenant_id' - 'visibility' - 'created_at' ORDER BY l.is_primary DESC, l.name, l.id)
        FROM public.ministry_locations l WHERE l.tenant_id = p_tenant AND l.visibility = 'public'), '[]'::jsonb))
    INTO result FROM public.ministry_profiles p WHERE p.tenant_id = p_tenant AND p.published;
  ELSE
    SELECT (value #>> '{}')::uuid INTO file_id FROM public.ministry_profile_fields WHERE tenant_id = p_tenant AND visibility = 'public' AND field = p_image;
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
