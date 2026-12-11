-- "Purchased" (ministry Products page): the caller's own downloads and other products across ministries, read-only. The sibling of 0211's
-- catalog_my_learning for product grants (entitlements.resource_type = 'product'), with the same access rules, bounds and setting hygiene.
-- One new owner-role read path: the caller's own product entitlements, active only while app.catalog_my_purchases is on. The flag joins the shared
-- owner-scope clears (blog_scope_clear, account_self_reset, community_definer_reset), so every other definer blanks it on entry.
DO $$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.catalog_my_learning') || ',';
  addition constant text := quote_literal('app.catalog_my_purchases') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_get_functiondef(signature::regprocedure);
    IF length(definition) - length(replace(definition,anchor,'')) <> length(anchor) THEN
      RAISE EXCEPTION 'expected one owner scope anchor in %',signature;
    END IF;
    EXECUTE replace(definition,anchor,anchor || addition);
  END LOOP;
END $$;--> statement-breakpoint
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY catalog_my_purchases ON public.entitlements FOR SELECT TO %I
    USING (user_id = nullif(current_setting('app.user_id', true), '') AND resource_type = 'product'
      AND current_setting('app.catalog_my_purchases', true) = 'on')$p$, current_user);
END $$;--> statement-breakpoint
-- The caller's products, newest grant first (at most 50 of their 200 newest product grants). A product is listed only while the caller's grant is
-- active (not revoked, started, not ended) and catalog_access(slug, 'metadata') still answers for them: published, and for a community-only or hidden
-- item, on a published community shelf the caller can read. Only the item's public metadata is returned; nobody else's rows and no draft are read.
-- Every app.* setting it sets (app.catalog_my_purchases, app.catalog_tenant) is saved on entry and put back on every return.
CREATE FUNCTION public.catalog_my_purchases() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
  prior_mine text := coalesce(current_setting('app.catalog_my_purchases', true), '');
  prior_tenant text := coalesce(current_setting('app.catalog_tenant', true), '');
  grants jsonb := '[]'::jsonb; g jsonb; v_tenant uuid; v_item uuid; v_slug text; meta jsonb; listed jsonb := '[]'::jsonb;
BEGIN
  IF actor IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.catalog_slug', '', true);
  PERFORM set_config('app.catalog_tenant', '', true);
  PERFORM set_config('app.catalog_learner_tenant', '', true);
  PERFORM set_config('app.catalog_my_notes', '', true);
  PERFORM set_config('app.catalog_my_learning', '', true);
  PERFORM set_config('app.catalog_progress_tenant', '', true);

  PERFORM set_config('app.catalog_my_purchases', 'on', true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('tenant', x.tenant_id, 'item', x.item_id, 'since', x.since) ORDER BY x.latest DESC), '[]'::jsonb) INTO grants
    FROM (SELECT e.tenant_id, e.catalog_item_id AS item_id, min(e.valid_from) AS since, max(e.created_at) AS latest FROM public.entitlements e
      WHERE e.user_id = actor AND e.resource_type = 'product' AND e.catalog_item_id IS NOT NULL AND e.revoked_at IS NULL
        AND e.valid_from <= now() AND (e.valid_until IS NULL OR e.valid_until > now())
      GROUP BY e.tenant_id, e.catalog_item_id ORDER BY max(e.created_at) DESC LIMIT 200) x;
  PERFORM set_config('app.catalog_my_purchases', '', true);

  FOR g IN SELECT value FROM jsonb_array_elements(grants) LOOP
    v_tenant := (g ->> 'tenant')::uuid; v_item := (g ->> 'item')::uuid; v_slug := NULL;
    PERFORM set_config('app.catalog_tenant', v_tenant::text, true);
    SELECT i.slug INTO v_slug FROM public.catalog_items i WHERE i.tenant_id = v_tenant AND i.id = v_item AND i.kind <> 'course' AND i.state = 'published';
    PERFORM set_config('app.catalog_tenant', '', true);
    CONTINUE WHEN v_slug IS NULL;
    -- The catalogue's own rules decide whether the caller may still see it (it clears the flags it uses on entry and exit).
    meta := public.catalog_access(v_slug, 'metadata', NULL);
    CONTINUE WHEN meta IS NULL OR meta ->> 'kind' IS NULL OR meta ->> 'kind' = 'course';
    listed := listed || jsonb_build_array(jsonb_build_object('slug', meta -> 'slug', 'kind', meta -> 'kind', 'title', meta -> 'title',
      'summary', meta -> 'summary', 'hasCover', coalesce((meta -> 'hasCover')::boolean, false), 'enrolledAt', g -> 'since'));
  END LOOP;

  SELECT coalesce(jsonb_agg(r ORDER BY (r ->> 'enrolledAt')::timestamptz DESC, r ->> 'slug'), '[]'::jsonb) INTO listed
    FROM (SELECT r FROM jsonb_array_elements(listed) r ORDER BY (r ->> 'enrolledAt')::timestamptz DESC, r ->> 'slug' LIMIT 50) s;
  PERFORM set_config('app.catalog_my_purchases', prior_mine, true);
  PERFORM set_config('app.catalog_tenant', prior_tenant, true);
  RETURN listed;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.catalog_my_purchases', prior_mine, true);
  PERFORM set_config('app.catalog_tenant', prior_tenant, true);
  RAISE;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_my_purchases() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_my_purchases() TO harvest_app;
