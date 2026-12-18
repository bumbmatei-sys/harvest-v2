ALTER TABLE "volunteer_roles" ADD COLUMN "campaign_id" uuid;--> statement-breakpoint
ALTER TABLE "volunteers" ADD COLUMN "leader" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "volunteer_roles" ADD CONSTRAINT "volunteer_roles_tenant_id_campaign_id_campaigns_tenant_id_id_fk" FOREIGN KEY ("tenant_id","campaign_id") REFERENCES "public"."campaigns"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "volunteer_roles" ADD CONSTRAINT "campaign_department_role" UNIQUE("tenant_id","campaign_id","department");--> statement-breakpoint
ALTER TABLE "volunteer_roles" ADD CONSTRAINT "campaign_department_required" CHECK ("volunteer_roles"."campaign_id" is null or "volunteer_roles"."department" is not null);--> statement-breakpoint
-- Temporary policies for upgrading under a FORCE RLS, non-bypass migration owner.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['campaign_drafts','campaign_draft_assignments','volunteer_roles','volunteers'] LOOP
    EXECUTE format('CREATE POLICY team_upgrade ON public.%I TO %I USING (true) WITH CHECK (true)',t,current_user);
  END LOOP;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.seed_campaign_roles(d public.campaign_drafts) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO public.volunteer_roles(tenant_id,campaign_id,department,name)
    SELECT DISTINCT d.tenant_id,d.campaign_id,k,initcap(replace(k,'_',' ')) FROM unnest(d.departments) k
    ON CONFLICT DO NOTHING;
  INSERT INTO public.volunteers(tenant_id,role_id,user_id,start_date,leader)
    SELECT a.tenant_id,r.id,a.user_id,d.finished_at::date,a.role='leader'
    FROM public.campaign_draft_assignments a JOIN public.volunteer_roles r
      ON r.tenant_id=a.tenant_id AND r.campaign_id=d.campaign_id AND r.department=a.department
    WHERE a.tenant_id=d.tenant_id AND a.draft_id=d.id;
END $$;
REVOKE ALL ON FUNCTION public.seed_campaign_roles(public.campaign_drafts) FROM PUBLIC, harvest_app;
SELECT public.seed_campaign_roles(d) FROM public.campaign_drafts d WHERE d.status='finished';
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['campaign_drafts','campaign_draft_assignments','volunteer_roles','volunteers'] LOOP
    EXECUTE format('DROP POLICY team_upgrade ON public.%I',t);
  END LOOP;
END $$;
--> statement-breakpoint
-- Only the winning Finish and a pending -> accepted transition may seed the roster.
CREATE FUNCTION public.campaign_team_sync() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE prev text := coalesce(current_setting('app.tenant_id',true),''); old_inv text := coalesce(current_setting('app.campaign_invite_tenant',true),''); target uuid; rid uuid;
BEGIN
  PERFORM set_config('app.tenant_id',NEW.tenant_id::text,true);
  INSERT INTO public.volunteer_roster_grants VALUES(pg_backend_pid(),pg_current_xact_id()::text,NEW.tenant_id);
  IF TG_TABLE_NAME='campaign_drafts' THEN
    PERFORM set_config('app.campaign_invite_tenant',NEW.tenant_id::text,true);
    PERFORM public.seed_campaign_roles(NEW);
    PERFORM set_config('app.campaign_invite_tenant',old_inv,true);
  ELSE
    SELECT campaign_id INTO target FROM public.campaign_drafts WHERE tenant_id=NEW.tenant_id AND id=NEW.draft_id;
    SELECT id INTO rid FROM public.volunteer_roles WHERE tenant_id=NEW.tenant_id AND campaign_id=target AND department=NEW.department FOR UPDATE;
    IF rid IS NOT NULL AND NOT EXISTS (SELECT FROM public.volunteers WHERE tenant_id=NEW.tenant_id AND role_id=rid AND user_id=NEW.accepted_by AND end_date IS NULL) THEN
      INSERT INTO public.volunteers(tenant_id,role_id,user_id,start_date,leader)
        VALUES(NEW.tenant_id,rid,NEW.accepted_by,current_date,NEW.role='leader');
    END IF;
  END IF;
  DELETE FROM public.volunteer_roster_grants WHERE backend=pg_backend_pid();
  PERFORM set_config('app.tenant_id',prev,true);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.campaign_team_sync() FROM PUBLIC, harvest_app;
CREATE TRIGGER campaign_team_finish AFTER UPDATE OF status ON public.campaign_drafts
  FOR EACH ROW WHEN (OLD.status='draft' AND NEW.status='finished') EXECUTE FUNCTION public.campaign_team_sync();
CREATE TRIGGER campaign_team_accept AFTER UPDATE OF status ON public.campaign_draft_invitations
  FOR EACH ROW WHEN (OLD.status='pending' AND NEW.status='accepted') EXECUTE FUNCTION public.campaign_team_sync();
--> statement-breakpoint
-- Return identifiers only. No directory notes, contact IDs, addresses or volunteer-wide read grant.
CREATE FUNCTION public.campaign_team(p_tenant uuid,p_campaign uuid)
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
  RETURN QUERY SELECT r.department,v.user_id,v.leader FROM public.volunteer_roles r
    LEFT JOIN public.volunteers v ON v.tenant_id=r.tenant_id AND v.role_id=r.id AND v.end_date IS NULL
    WHERE r.tenant_id=p_tenant AND r.campaign_id=p_campaign;
  DELETE FROM public.volunteer_roster_grants WHERE backend=pg_backend_pid();
END $$;
REVOKE ALL ON FUNCTION public.campaign_team(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.campaign_team(uuid,uuid) TO harvest_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.campaign_list_progress(p_tenant uuid, p_campaigns uuid[], p_events boolean)
RETURNS TABLE (id uuid, done integer)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
  stored_role text; manage_events boolean;
  prior_campaign_list_progress text := coalesce(current_setting('app.campaign_list_progress', true), '');
  prior_campaign_budget_tenant text := coalesce(current_setting('app.campaign_budget_tenant', true), '');
  prior_events_tenant text := coalesce(current_setting('app.events_tenant', true), '');
  prior_community_definer_tenant text := coalesce(current_setting('app.community_definer_tenant', true), '');
BEGIN
  -- Rejected arguments leave the caller's scope untouched.
  IF actor IS NULL OR p_tenant IS NULL OR coalesce(cardinality(p_campaigns), 0) NOT BETWEEN 1 AND 100
    OR p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid THEN RETURN; END IF;
  PERFORM set_config('app.campaign_list_progress', p_tenant::text, true);
  SELECT m.role_id INTO stored_role FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor;
  IF stored_role IS NULL OR coalesce(public.access_role(p_tenant, actor, 'campaigns', stored_role), '') NOT IN ('owner', 'admin', 'member', 'viewer') THEN
    PERFORM set_config('app.campaign_list_progress', prior_campaign_list_progress, true);
    RETURN;
  END IF;
  manage_events := public.access_role(p_tenant, actor, 'communities', stored_role) IN ('owner', 'admin');
  PERFORM set_config('app.campaign_budget_tenant', p_tenant::text, true);
  IF p_events THEN
    PERFORM set_config('app.events_tenant', p_tenant::text, true);
    PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
  ELSE
    PERFORM set_config('app.events_tenant', '', true);
    PERFORM set_config('app.community_definer_tenant', '', true);
  END IF;

  -- Mirror the automatic checklist items. Event evidence uses the same visibility predicate as the campaign events list.
  RETURN QUERY
    SELECT c.id, (SELECT count(*)::integer FROM (
      SELECT i.item FROM public.campaign_checklist_items i
        WHERE i.tenant_id = p_tenant AND i.campaign_id = c.id AND i.done AND i.item <> 'assign_leaders'
      UNION SELECT 'assign_leaders' WHERE cardinality(d.departments) > 0 AND d.departments <@ leaders.departments
      UNION SELECT 'assign_counseling' WHERE 'counseling' = ANY(d.departments) AND 'counseling' = ANY(leaders.departments)
      UNION SELECT 'define_budget' WHERE EXISTS (
        SELECT FROM public.campaign_budget_lines b WHERE b.tenant_id = p_tenant AND b.campaign_id = c.id)
      UNION SELECT 'create_events' WHERE p_events AND EXISTS (
        SELECT FROM public.campaign_event_links l JOIN public.events e ON e.tenant_id = l.tenant_id AND e.id = l.event_id
        WHERE l.tenant_id = p_tenant AND l.campaign_id = c.id
          AND (manage_events OR (e.published_at IS NOT NULL AND e.status = 'published'
            AND public.events_sources(p_tenant, e.id, actor, statement_timestamp()) <> '{}'::jsonb)))
    ) completed)
    FROM public.campaigns c
    LEFT JOIN public.campaign_drafts d ON d.tenant_id = c.tenant_id AND d.campaign_id = c.id
    LEFT JOIN LATERAL (
      SELECT array_agg(a.department) AS departments FROM public.campaign_team(p_tenant,c.id) a WHERE a.leader
    ) leaders ON true
    WHERE c.tenant_id = p_tenant AND c.id = ANY(p_campaigns) AND c.archived_at IS NULL;
  PERFORM set_config('app.campaign_list_progress', prior_campaign_list_progress, true);
  PERFORM set_config('app.campaign_budget_tenant', prior_campaign_budget_tenant, true);
  PERFORM set_config('app.events_tenant', prior_events_tenant, true);
  PERFORM set_config('app.community_definer_tenant', prior_community_definer_tenant, true);
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.campaign_list_progress', prior_campaign_list_progress, true);
  PERFORM set_config('app.campaign_budget_tenant', prior_campaign_budget_tenant, true);
  PERFORM set_config('app.events_tenant', prior_events_tenant, true);
  PERFORM set_config('app.community_definer_tenant', prior_community_definer_tenant, true);
  RAISE;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.campaign_list_progress(uuid, uuid[], boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.campaign_list_progress(uuid, uuid[], boolean) TO harvest_app;
--> statement-breakpoint
-- Preserve the wizard invitation lifecycle. Resending revokes the old link and inserts a fresh token.
CREATE POLICY team_invite ON public.campaign_draft_invitations FOR INSERT TO harvest_app
  WITH CHECK (public.volunteer_role(tenant_id) IN ('owner','admin') AND created_by=current_setting('app.user_id',true)
    AND status='pending' AND responded_at IS NULL AND accepted_by IS NULL
    AND EXISTS (SELECT FROM public.campaign_drafts d WHERE d.tenant_id=campaign_draft_invitations.tenant_id
      AND d.id=campaign_draft_invitations.draft_id AND d.status='finished' AND campaign_draft_invitations.department=ANY(d.departments)));
CREATE POLICY team_revoke ON public.campaign_draft_invitations AS RESTRICTIVE FOR UPDATE TO harvest_app
  USING (public.volunteer_role(tenant_id) IN ('owner','admin') OR EXISTS (
    SELECT FROM public.campaign_drafts d WHERE d.tenant_id=campaign_draft_invitations.tenant_id
      AND d.id=campaign_draft_invitations.draft_id AND d.status='draft')) WITH CHECK (true);
--> statement-breakpoint
-- Preserve account export's actor filter and cap.
DO $$
DECLARE original text := pg_get_functiondef('public.account_export()'::regprocedure);
  anchor text := $a$'volunteerId', v.id,$a$;
BEGIN
  IF strpos(original,anchor)=0 THEN RAISE EXCEPTION 'missing volunteer export'; END IF;
  EXECUTE replace(original,anchor,anchor || $a$ 'leader', v.leader,$a$);
END $$;
