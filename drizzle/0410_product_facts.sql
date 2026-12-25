-- The product page's facts cards: the type and size of each file of a published, free product, to whoever may read its page. No names, ids or storage keys.
-- Same files and order as the person's own list (catalog_access 'content').
CREATE FUNCTION public.catalog_landing_files(p_slug text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE item public.catalog_items%ROWTYPE; result jsonb;
BEGIN
  IF public.catalog_access(p_slug, 'metadata') IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.catalog_slug', p_slug, true);
  SELECT * INTO item FROM public.catalog_items i WHERE i.slug = p_slug AND i.state = 'published' AND i.kind = 'download';
  PERFORM set_config('app.catalog_slug', '', true);
  IF item.id IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.catalog_tenant', item.tenant_id::text, true);
  -- Free only: a product with a stored price answers nothing.
  IF EXISTS (SELECT FROM public.catalog_landings g WHERE g.tenant_id = item.tenant_id AND g.item_id = item.id AND g.price_cents IS NOT NULL) THEN
    PERFORM set_config('app.catalog_tenant', '', true);
    RETURN '[]'::jsonb;
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('mime', f.mime, 'size', f.size) ORDER BY c.position), '[]'::jsonb) INTO result
    FROM public.catalog_files c JOIN public.files f ON f.tenant_id = c.tenant_id AND f.id = c.file_id
    WHERE c.tenant_id = item.tenant_id AND c.item_id = item.id AND f.visibility = 'private' AND f.status = 'ready';
  PERFORM set_config('app.catalog_tenant', '', true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_landing_files(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_landing_files(text) TO harvest_app;
--> statement-breakpoint
-- A ministry's own team does not review its own products (25 Dec): anyone who may edit them is neither offered a review nor can save one. Reviews already there stay.
CREATE FUNCTION public.catalog_own_team(p_tenant uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); team boolean := false;
  previous_tenant text := coalesce(current_setting('app.tenant_id', true), ''); previous_access text := coalesce(current_setting('app.access_tenant', true), '');
BEGIN
  IF actor IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  PERFORM set_config('app.access_tenant', p_tenant::text, true);
  team := EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor
    AND public.access_role(m.tenant_id, m.user_id, 'catalog', m.role_id) IN ('owner', 'admin'));
  PERFORM set_config('app.tenant_id', previous_tenant, true);
  PERFORM set_config('app.access_tenant', previous_access, true);
  RETURN team;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_own_team(uuid) FROM PUBLIC, harvest_app;--> statement-breakpoint
-- Both review functions are patched in place, so every other rule of theirs stays.
DO $$
DECLARE def text; patched text; r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('public.catalog_review_save(text,integer,text)', 'IF eligible THEN', E'eligible := eligible AND NOT (item.kind = ''download'' AND public.catalog_own_team(item.tenant_id));\n  IF eligible THEN'),
    ('public.catalog_landing(text)', 'result := jsonb_build_object(''slug''', E'IF item.kind = ''download'' AND public.catalog_own_team(item.tenant_id) THEN eligible := false; mine := NULL; END IF;\n  result := jsonb_build_object(''slug''')
  ) AS v(target, anchor, added) LOOP
    def := pg_catalog.pg_get_functiondef(r.target::regprocedure);
    patched := pg_catalog.replace(def, r.anchor, r.added);
    IF pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(r.added) - pg_catalog.length(r.anchor) THEN
      RAISE EXCEPTION '%: expected exactly one place to patch', r.target;
    END IF;
    EXECUTE patched;
  END LOOP;
END $$;
