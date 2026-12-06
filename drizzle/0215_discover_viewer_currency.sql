-- Expose one supported pricing currency to the current viewer. The payment
-- account itself keeps its staff-only application policy.
DO $$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.notification_area_lookup') || ',';
  addition constant text := quote_literal('app.discover_viewer_currency') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_get_functiondef(signature::regprocedure);
    IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN
      RAISE EXCEPTION 'discover viewer currency: expected one scope anchor in %', signature;
    END IF;
    EXECUTE replace(definition, anchor, anchor || addition);
  END LOOP;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  EXECUTE format($policy$
    CREATE POLICY discover_currency_memberships ON public.workspace_members FOR SELECT TO %I
      USING (current_setting('app.discover_viewer_currency', true) = 'on'
        AND user_id = nullif(current_setting('app.user_id', true), ''))
  $policy$, current_user);
  EXECUTE format($policy$
    CREATE POLICY discover_currency_payment_account ON public.ministry_payment_accounts FOR SELECT TO %I
      USING (current_setting('app.discover_viewer_currency', true) = 'on' AND disconnected_at IS NULL
        AND EXISTS (SELECT FROM public.workspace_members m
          WHERE m.tenant_id = ministry_payment_accounts.tenant_id
            AND m.user_id = nullif(current_setting('app.user_id', true), '')))
  $policy$, current_user);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.discover_viewer_currency() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
  prior jsonb;
  ministry_currency text;
  profile_locale text;
  region text;
BEGIN
  IF actor IS NULL THEN RETURN 'USD'; END IF;
  prior := public.blog_scope_clear();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.discover_viewer_currency', 'on', true);
  -- A global search has no selected ministry. A shared currency across the
  -- viewer's configured ministries gives an unambiguous default.
  SELECT CASE WHEN count(DISTINCT a.currency) = 1 THEN min(a.currency) END INTO ministry_currency
    FROM public.ministry_payment_accounts a
    JOIN public.workspace_members m USING (tenant_id)
    WHERE m.user_id = actor AND a.disconnected_at IS NULL AND a.currency IN ('USD', 'EUR', 'GBP', 'RON');
  PERFORM public.blog_scope_restore(prior);
  IF ministry_currency IS NOT NULL THEN RETURN ministry_currency; END IF;

  SELECT lower(btrim(u.locale)) INTO profile_locale FROM public.users u WHERE u.id = actor;
  region := (regexp_match(profile_locale, '^[a-z]{2,3}(?:-[a-z]{4})?-([a-z]{2})(?:-|$)'))[1];
  RETURN CASE
    WHEN region = 'gb' THEN 'GBP'
    WHEN region = 'ro' OR (region IS NULL AND profile_locale = 'ro') THEN 'RON'
    WHEN region IN ('at','be','bg','cy','de','ee','es','fi','fr','gr','hr','ie','it','lt','lu','lv','mt','nl','pt','si','sk') THEN 'EUR'
    ELSE 'USD'
  END;
END $$;
REVOKE ALL ON FUNCTION public.discover_viewer_currency() FROM PUBLIC, harvest_app;
GRANT EXECUTE ON FUNCTION public.discover_viewer_currency() TO harvest_app;
