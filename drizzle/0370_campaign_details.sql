-- "Edit project": owners and admins of a live campaign change its details through this one function. The app role still may UPDATE only
-- status, archive, tools and the timestamp of a campaign, so no grant widens.
DO $$
DECLARE scope constant text := 'tenant_id = nullif(current_setting(''app.campaign_details'', true), '''')::uuid';
BEGIN
  EXECUTE format('CREATE POLICY campaign_details_read ON public.campaigns FOR SELECT TO %I USING (%s)', current_user, scope);
  EXECUTE format('CREATE POLICY campaign_details_write ON public.campaigns FOR UPDATE TO %I USING (%s AND archived_at IS NULL) WITH CHECK (%s AND archived_at IS NULL)', current_user, scope, scope);
END $$;--> statement-breakpoint
CREATE FUNCTION public.campaign_details_update(p_tenant uuid, p_campaign uuid, p_name text, p_description text, p_place text, p_start date, p_end date, p_time_zone text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE changed integer;
BEGIN
  IF p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid OR NOT EXISTS (
    SELECT FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) IN ('owner', 'admin')) THEN RETURN false; END IF;
  PERFORM set_config('app.campaign_details', p_tenant::text, true);
  -- The drawer shows city and country as one line: an unchanged line keeps both, a new one replaces both.
  UPDATE public.campaigns SET name = p_name, description = p_description,
    city_region = CASE WHEN p_place IS NOT DISTINCT FROM nullif(concat_ws(', ', city_region, country), '') THEN city_region ELSE p_place END,
    country = CASE WHEN p_place IS NOT DISTINCT FROM nullif(concat_ws(', ', city_region, country), '') THEN country END,
    start_date = p_start, end_date = p_end,
    time_zone = p_time_zone, structure = coalesce(structure, 'single'), updated_at = clock_timestamp()
    WHERE tenant_id = p_tenant AND id = p_campaign AND archived_at IS NULL;
  GET DIAGNOSTICS changed = ROW_COUNT;
  PERFORM set_config('app.campaign_details', '', true);
  RETURN changed = 1;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.campaign_details_update(uuid, uuid, text, text, text, date, date, text) FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.campaign_details_update(uuid, uuid, text, text, text, date, date, text) TO harvest_app;
--> statement-breakpoint
-- Every reset of the owner-role flags blanks this one too (added once to each reset function, found by name).
DO $$ DECLARE fn text; def text; marker constant text := '''app.events_tenant''';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, marker, '')) <> length(marker) OR position('app.campaign_details' IN def) > 0 THEN
      RAISE EXCEPTION 'campaign details: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, marker, marker || ',''app.campaign_details''');
  END LOOP;
END $$;
