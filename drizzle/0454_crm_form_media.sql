-- Option B (U03-11): Private draft form cover and logo pictures until published.
-- Draft picture IDs live in form_versions.definition (coverFileId, logoFileId) while remaining private in public.files.
-- Published versions record cover_file_id and logo_file_id on crm_form_publications; public.crm_form_public_media()
-- serves bytes only for the currently active published version of a non-archived form.

ALTER TABLE public.crm_form_publications
  ADD COLUMN cover_file_id uuid,
  ADD COLUMN logo_file_id uuid;
--> statement-breakpoint
CREATE FUNCTION public.crm_form_guard_media() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE wanted uuid;
BEGIN
  FOREACH wanted IN ARRAY ARRAY[NEW.cover_file_id, NEW.logo_file_id] LOOP
    IF wanted IS NULL THEN CONTINUE; END IF;
    PERFORM 1 FROM public.files
      WHERE tenant_id = NEW.tenant_id
        AND id = wanted
        AND status = 'ready'
        AND NOT social_upload
        AND mime IN ('image/jpeg', 'image/png', 'image/webp');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'form media must be a ready image in this ministry';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER crm_form_guard_media
  BEFORE INSERT OR UPDATE OF tenant_id, cover_file_id, logo_file_id ON public.crm_form_publications
  FOR EACH ROW EXECUTE FUNCTION public.crm_form_guard_media();
--> statement-breakpoint
DO $$
BEGIN
  EXECUTE format(
    $p$CREATE POLICY crm_form_definer_files_read ON public.files FOR SELECT TO %I
      USING (tenant_id = nullif(current_setting('app.crm_forms_tenant', true), '')::uuid
        AND status = 'ready'
        AND NOT social_upload
        AND mime IN ('image/jpeg', 'image/png', 'image/webp'))$p$,
    current_user
  );
END $$;
--> statement-breakpoint
-- Update crm_form_transition_scoped to persist cover_file_id and logo_file_id on new publications
-- and verify they reference ready non-social image files belonging to the same ministry.
DO $$
DECLARE def text; patched text;
BEGIN
  def := pg_get_functiondef('public.crm_form_transition_scoped(uuid, uuid, text, text, integer)'::regprocedure);
  patched := replace(
    def,
    'notice uuid; consent jsonb; notice_number integer; active_version uuid;',
    'notice uuid; consent jsonb; notice_number integer; active_version uuid; v_cover uuid; v_logo uuid; v_file uuid;'
  );
  IF patched = def THEN RAISE EXCEPTION 'transition declarations not found'; END IF;
  def := patched;
  patched := replace(
    def,
    'SELECT notice_version_id INTO notice FROM public.crm_form_publications',
    $block$v_cover := nullif(draft.definition->>'coverFileId', '')::uuid;
    v_logo := nullif(draft.definition->>'logoFileId', '')::uuid;
    FOREACH v_file IN ARRAY ARRAY[v_cover, v_logo] LOOP
      IF v_file IS NULL THEN CONTINUE; END IF;
      PERFORM 1 FROM public.files
        WHERE tenant_id = p_tenant AND id = v_file AND status = 'ready'
          AND NOT social_upload
          AND mime IN ('image/jpeg', 'image/png', 'image/webp');
      IF NOT FOUND THEN RETURN 'invalid_media'; END IF;
    END LOOP;
    SELECT notice_version_id INTO notice FROM public.crm_form_publications$block$
  );
  IF patched = def THEN RAISE EXCEPTION 'transition publication lookup not found'; END IF;
  def := patched;
  patched := replace(
    def,
    'INSERT INTO public.crm_form_publications (tenant_id, form_id, version_id, notice_version_id, published_by, definition)',
    'INSERT INTO public.crm_form_publications (tenant_id, form_id, version_id, notice_version_id, published_by, definition, cover_file_id, logo_file_id)'
  );
  IF patched = def THEN RAISE EXCEPTION 'transition publication columns not found'; END IF;
  def := patched;
  patched := regexp_replace(
    def,
    '(VALUES \(p_tenant, p_form, draft\.id, notice, actor, [^;]+)\);',
    '\1, v_cover, v_logo);'
  );
  IF patched = def THEN RAISE EXCEPTION 'transition publication values not found'; END IF;
  EXECUTE patched;
END $$;
--> statement-breakpoint
-- Update crm_form_public_form_scoped to strip private file UUIDs and expose hasCover / hasLogo booleans
-- that are true only when the referenced file is ready, non-social, and an allowed image MIME type.
DO $$
DECLARE def text; patched text;
BEGIN
  def := pg_get_functiondef('public.crm_form_public_form_scoped(text, text, text)'::regprocedure);
  patched := replace(
    def,
    'SELECT v.definition, v.notice_version_id, n.body, n.body_sha256, n.version INTO snapshot',
    $sel$SELECT v.definition, v.notice_version_id,
      EXISTS (SELECT 1 FROM public.files f WHERE f.tenant_id = v.tenant_id AND f.id = v.cover_file_id AND f.status = 'ready' AND NOT f.social_upload AND f.mime IN ('image/jpeg', 'image/png', 'image/webp')) AS has_cover,
      EXISTS (SELECT 1 FROM public.files f WHERE f.tenant_id = v.tenant_id AND f.id = v.logo_file_id AND f.status = 'ready' AND NOT f.social_upload AND f.mime IN ('image/jpeg', 'image/png', 'image/webp')) AS has_logo,
      n.body, n.body_sha256, n.version INTO snapshot$sel$
  );
  IF patched = def THEN RAISE EXCEPTION 'public form select not found'; END IF;
  def := patched;
  patched := replace(
    def,
    $old$RETURN jsonb_build_object('versionId', address.version_id, 'definition', snapshot.definition - 'ministryName',
    'ministryName', snapshot.definition->>'ministryName',
    'notice', jsonb_build_object('version', snapshot.version, 'body', snapshot.body, 'hash', snapshot.body_sha256));$old$,
    $new$RETURN jsonb_build_object('versionId', address.version_id, 'definition', snapshot.definition - 'ministryName' - 'coverFileId' - 'logoFileId',
    'ministryName', snapshot.definition->>'ministryName',
    'hasCover', snapshot.has_cover, 'hasLogo', snapshot.has_logo,
    'notice', jsonb_build_object('version', snapshot.version, 'body', snapshot.body, 'hash', snapshot.body_sha256));$new$
  );
  IF patched = def THEN RAISE EXCEPTION 'public form return not found'; END IF;
  EXECUTE patched;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.crm_form_public_media_scoped(p_slug text, p_kind text)
RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE address record; wanted uuid; file record;
BEGIN
  IF current_database() !~ '^harvest_test(_|$)' OR public.valid_crm_form_slug(p_slug) IS NOT TRUE
    OR p_kind NOT IN ('cover', 'logo') THEN RETURN NULL; END IF;
  PERFORM set_config('app.crm_forms_slug', p_slug, true);
  SELECT * INTO address FROM shown.crm_form_addresses_shown WHERE slug = p_slug;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM set_config('app.crm_forms_tenant', address.tenant_id::text, true);
  SELECT CASE WHEN p_kind = 'cover' THEN v.cover_file_id ELSE v.logo_file_id END INTO wanted
    FROM public.crm_form_publications v
    JOIN public.forms f ON f.tenant_id = v.tenant_id AND f.id = v.form_id AND f.archived_at IS NULL
    WHERE v.tenant_id = address.tenant_id AND v.form_id = address.form_id AND v.version_id = address.version_id;
  IF wanted IS NULL THEN RETURN NULL; END IF;
  SELECT f.key, f.mime, f.size INTO file
    FROM public.files f
    WHERE f.tenant_id = address.tenant_id AND f.id = wanted
      AND f.status = 'ready' AND NOT f.social_upload AND f.mime IN ('image/jpeg', 'image/png', 'image/webp');
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('key', file.key, 'mime', file.mime, 'size', file.size, 'versionId', address.version_id);
END $$;
REVOKE ALL ON FUNCTION public.crm_form_public_media_scoped(text, text) FROM PUBLIC, harvest_app;
--> statement-breakpoint
CREATE FUNCTION public.crm_form_public_media(p_slug text, p_kind text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
  prior_crm_forms_slug text := current_setting('app.crm_forms_slug', true);
  prior_crm_forms_tenant text := current_setting('app.crm_forms_tenant', true);
BEGIN
  PERFORM set_config('app.crm_forms_slug', '', true);
  PERFORM set_config('app.crm_forms_tenant', '', true);
  result := public.crm_form_public_media_scoped($1, $2);
  PERFORM set_config('app.crm_forms_slug', coalesce(prior_crm_forms_slug, ''), true);
  PERFORM set_config('app.crm_forms_tenant', coalesce(prior_crm_forms_tenant, ''), true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.crm_form_public_media(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.crm_form_public_media(text, text) TO harvest_app;
