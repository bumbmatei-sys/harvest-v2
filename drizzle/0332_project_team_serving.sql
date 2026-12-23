-- U07: an accepted serving invitation can give a role on a project's team. The person need not be a member of the ministry, so the team lists their
-- account too, and the invited person sees which project the team belongs to.
CREATE OR REPLACE FUNCTION public.campaign_team(p_tenant uuid,p_campaign uuid)
RETURNS TABLE(department text,person text,leader boolean) LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := coalesce(current_setting('app.campaign_list_progress',true),'');
BEGIN
  PERFORM set_config('app.campaign_list_progress',p_tenant::text,true);
  IF p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id',true),'')::uuid OR NOT EXISTS (
    SELECT FROM public.workspace_members m WHERE m.tenant_id=p_tenant AND m.user_id=current_setting('app.user_id',true)
      AND public.access_role(m.tenant_id,m.user_id,'campaigns',m.role_id) IN ('owner','admin','member','viewer')
  ) THEN
    PERFORM set_config('app.campaign_list_progress',prior,true);
    RETURN;
  END IF;
  PERFORM set_config('app.campaign_list_progress',prior,true);
  INSERT INTO public.volunteer_roster_grants VALUES(pg_backend_pid(),pg_current_xact_id()::text,p_tenant);
  RETURN QUERY SELECT r.department,coalesce(v.user_id,v.account_id),v.leader FROM public.volunteer_roles r
    LEFT JOIN public.volunteers v ON v.tenant_id=r.tenant_id AND v.role_id=r.id AND v.end_date IS NULL
    WHERE r.tenant_id=p_tenant AND r.campaign_id=p_campaign;
  DELETE FROM public.volunteer_roster_grants WHERE backend=pg_backend_pid();
END $$;--> statement-breakpoint
DO $$
BEGIN
  -- The owner of the serving functions reads a project's name only while naming a team of the ministry it has entered.
  EXECUTE format('CREATE POLICY serving_team_names ON public.campaigns FOR SELECT TO %I USING (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid
    AND tenant_id::text = current_setting(''app.serving_team_names'', true))', current_user);
END $$;--> statement-breakpoint
CREATE FUNCTION public.serving_team_name(p_campaign uuid, p_name text) RETURNS text LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := coalesce(current_setting('app.serving_team_names', true), ''); project text;
BEGIN
  IF p_campaign IS NULL THEN RETURN p_name; END IF;
  PERFORM set_config('app.serving_team_names', coalesce(current_setting('app.tenant_id', true), ''), true);
  SELECT c.name INTO project FROM public.campaigns c WHERE c.id = p_campaign;
  PERFORM set_config('app.serving_team_names', prior, true);
  RETURN coalesce(project || ' · ' || p_name, p_name);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.serving_team_name(uuid, text) FROM PUBLIC, harvest_app;--> statement-breakpoint
DO $$
DECLARE body text := pg_get_functiondef('public.serving_mine()'::regprocedure);
BEGIN
  IF position('''name'', r.name)' IN body) = 0 OR position('''team'', r.name' IN body) = 0 THEN RAISE EXCEPTION 'serving_mine changed'; END IF;
  body := replace(body, '''name'', r.name)', '''name'', public.serving_team_name(r.campaign_id, r.name))');
  EXECUTE replace(body, '''team'', r.name', '''team'', public.serving_team_name(r.campaign_id, r.name)');
END $$;
--> statement-breakpoint
-- Add the new flag exactly once to each reset function, found by name so the latest body is the one changed.
DO $$ DECLARE fn text; def text; marker constant text := '''app.events_tenant''';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, marker, '')) <> length(marker) OR position('app.serving_team_names' IN def) > 0 THEN
      RAISE EXCEPTION 'serving team names: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, marker, marker || ',''app.serving_team_names''');
  END LOOP;
END $$;
