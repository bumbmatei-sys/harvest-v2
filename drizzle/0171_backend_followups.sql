-- Backend follow-ups (logged 28-29 Nov).
--
-- 1. Community shelf prices in one call. The shelf used to call catalog_access(slug, 'metadata') once per row, which ran the full
--    item resolver (and a FOR SHARE row lock) for each of up to 200 items. This returns the same price for every item in one
--    statement, with the same rule: a published item with a public visibility, or a hidden or community-only item on a published
--    community the caller can read. The community the shelf belongs to is checked once.
CREATE FUNCTION public.catalog_shelf_prices(p_tenant uuid, p_community uuid, p_items uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
  here boolean; result jsonb;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM set_config('app.user_id', coalesce(actor, ''), true);
  PERFORM set_config('app.catalog_slug', '', true);
  PERFORM set_config('app.catalog_tenant', '', true);
  PERFORM set_config('app.catalog_learner_tenant', '', true);
  PERFORM set_config('app.catalog_my_notes', '', true);
  PERFORM set_config('app.catalog_progress_tenant', '', true);
  PERFORM public.community_definer_reset();
  IF actor IS NOT NULL AND p_tenant IS NOT NULL AND p_community IS NOT NULL AND cardinality(p_items) BETWEEN 1 AND 200 THEN
    PERFORM set_config('app.catalog_tenant', p_tenant::text, true);
    PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
    here := EXISTS (SELECT FROM public.communities c WHERE c.tenant_id = p_tenant AND c.id = p_community AND c.status = 'published')
      AND public.community_can_read(p_tenant, p_community);
    SELECT jsonb_object_agg(i.id, public.catalog_display_price(g.price_cents, g.currency, g.sale_cents, g.sale_starts_at, g.sale_ends_at,
        statement_timestamp())) INTO result
      FROM public.catalog_items i
      JOIN public.community_product_links link ON link.tenant_id = i.tenant_id AND link.item_id = i.id AND link.community_id = p_community
      JOIN public.catalog_landings g ON g.tenant_id = i.tenant_id AND g.item_id = i.id AND g.price_cents IS NOT NULL
      WHERE i.tenant_id = p_tenant AND i.id = ANY(p_items) AND i.state = 'published'
        AND i.visibility IN ('listed', 'unlisted', 'hidden', 'public', 'community')
        AND CASE WHEN i.visibility NOT IN ('hidden', 'community') OR here THEN true
          ELSE EXISTS (SELECT FROM public.community_product_links l
            JOIN public.communities c ON c.tenant_id = l.tenant_id AND c.id = l.community_id AND c.status = 'published'
            WHERE l.tenant_id = i.tenant_id AND l.item_id = i.id AND public.community_can_read(l.tenant_id, l.community_id)) END;
  END IF;
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.catalog_tenant', '', true);
  RETURN coalesce(result, '{}'::jsonb);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_shelf_prices(uuid, uuid, uuid[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_shelf_prices(uuid, uuid, uuid[]) TO harvest_app;--> statement-breakpoint

-- 2. The contact merge moves a verified-contact review marker (0160). Its helper turned on app.retention_jobs, the flag that opens
--    every retention policy (contact, consent, note and task reads, audit and case deletes), and then blanked that flag for the rest
--    of the transaction. It now uses a flag that opens only the review table, and leaves app.retention_jobs untouched.
CREATE POLICY retention_contact_move ON public.retention_contact_reviews TO CURRENT_USER
  USING (current_setting('app.retention_contact_move', true) = 'on')
  WITH CHECK (current_setting('app.retention_contact_move', true) = 'on');--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.retention_move_verified_contact(p_tenant uuid, p_target uuid, p_source uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM set_config('app.retention_contact_move', 'on', true);
  INSERT INTO public.retention_contact_reviews(tenant_id, contact_id, verified_at)
    SELECT tenant_id, p_target, verified_at FROM public.retention_contact_reviews
    WHERE tenant_id = p_tenant AND contact_id = p_source
  ON CONFLICT (tenant_id, contact_id) DO UPDATE SET verified_at = greatest(public.retention_contact_reviews.verified_at, EXCLUDED.verified_at),
    review_due = false;
  PERFORM set_config('app.retention_contact_move', '', true);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.retention_move_verified_contact(uuid, uuid, uuid) FROM PUBLIC, harvest_app;
--> statement-breakpoint
-- The scope reset helpers clear the new flag too, like every other app.* flag an owner policy reads (0160 did the same for app.retention_jobs).
DO $$
DECLARE signature text; def text; updated text;
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(signature::regprocedure);
    updated := replace(def, '''app.retention_jobs'',', '''app.retention_jobs'',''app.retention_contact_move'',');
    IF length(updated) - length(def) <> length('''app.retention_contact_move'',') THEN
      RAISE EXCEPTION 'Expected one retention scope anchor in %', signature;
    END IF;
    EXECUTE updated;
  END LOOP;
END $$;
