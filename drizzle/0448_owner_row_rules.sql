-- Three functions that answered wrongly when the database owner is bound by row rules. With an owner that bypasses them nothing changes.
--
-- 1. Erasing or merging a person clears or moves the link on their tasks. That update runs inside the CRM's own functions, as the database owner, and this
-- trigger read the task's project again; task_projects shows nothing to an owner that is bound by row rules, so the task looked to be in no project.
-- The project is now read only when the task is given a project or a campaign. Everything else is unchanged from 0248; CREATE OR REPLACE keeps the
-- owner, the grants and the trigger.
CREATE OR REPLACE FUNCTION public.link_campaign_task() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE target uuid; placed boolean;
BEGIN
  -- IF, not one expression: OLD is not there on an insert.
  IF TG_OP='INSERT' THEN placed:=true;
  ELSE placed:=NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.campaign_id IS DISTINCT FROM OLD.campaign_id;
  END IF;
  IF NEW.project_id IS NOT NULL THEN
    IF placed THEN
      SELECT campaign_id INTO target FROM public.task_projects WHERE tenant_id=NEW.tenant_id AND id=NEW.project_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'unavailable project'; END IF;
      IF NEW.campaign_id IS NOT NULL AND NEW.campaign_id IS DISTINCT FROM target THEN RAISE EXCEPTION 'campaign mismatch'; END IF;
      NEW.campaign_id := target;
    END IF;
  ELSIF NEW.campaign_id IS NOT NULL AND NOT NEW.is_milestone THEN
    RAISE EXCEPTION 'campaign task requires a project';
  END IF;
  IF NEW.campaign_id IS NOT NULL AND (NEW.contact_id IS NOT NULL OR NEW.company_id IS NOT NULL OR NEW.opportunity_id IS NOT NULL)
    THEN RAISE EXCEPTION 'private CRM links cannot be exposed on campaign boards'; END IF;
  IF NEW.milestone_id IS NOT NULL AND NOT EXISTS (SELECT FROM public.crm_tasks m WHERE m.tenant_id=NEW.tenant_id AND m.campaign_id=NEW.campaign_id
    AND m.id=NEW.milestone_id AND m.is_milestone AND m.archived_at IS NULL) THEN RAISE EXCEPTION 'invalid milestone'; END IF;
  IF NEW.status='done' AND (TG_OP='INSERT' OR OLD.status<>'done') THEN NEW.completed_by:=current_setting('app.user_id',true);
  ELSIF NEW.status<>'done' THEN NEW.completed_by:=NULL; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
-- 2. A visitor's "going" counts the seats taken. Members who got theirs through a community were not seen, because this function did not open the community
--    read that the members' own path opens (events_operate). bio_scope_restore already puts the setting back on every way out.
DO $$
DECLARE definition text := pg_catalog.pg_get_functiondef('public.event_public_rsvp(text,text,text)'::regprocedure);
  anchor constant text := $a$PERFORM set_config('app.events_tenant', page.tenant_id::text, true);$a$;
BEGIN
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION '0448: expected one anchor in public.event_public_rsvp';
  END IF;
  EXECUTE pg_catalog.replace(definition, anchor, anchor || $b$
  PERFORM set_config('app.community_definer_tenant', page.tenant_id::text, true);$b$);
END $$;--> statement-breakpoint
-- 3. The sender of automatic messages asks for the ministry's plan (0431); the plan table had no rule for that read, so every ministry looked free.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY ministry_plan_count_read ON public.ministry_plans FOR SELECT TO %I
    USING (current_setting('app.ministry_plan_count', true) = 'on' AND tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$p$, current_user);
END $$;
