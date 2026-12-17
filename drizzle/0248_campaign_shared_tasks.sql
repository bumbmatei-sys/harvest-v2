ALTER TABLE "crm_tasks" ADD COLUMN "campaign_id" uuid;--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD COLUMN "is_milestone" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD COLUMN "milestone_id" uuid;--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD COLUMN "completed_by" text;--> statement-breakpoint
ALTER TABLE "task_projects" ADD COLUMN "campaign_id" uuid;--> statement-breakpoint
ALTER TABLE "task_projects" ADD COLUMN "department" text;--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD CONSTRAINT "task_campaign_identity" UNIQUE("tenant_id","campaign_id","id");--> statement-breakpoint
ALTER TABLE "task_projects" ADD CONSTRAINT "task_project_department" UNIQUE("tenant_id","campaign_id","department");--> statement-breakpoint
ALTER TABLE "task_projects" ADD CONSTRAINT "task_project_campaign_identity" UNIQUE("tenant_id","campaign_id","id");--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD CONSTRAINT "task_milestone_scope" CHECK ("crm_tasks"."milestone_id" is null or ("crm_tasks"."campaign_id" is not null and not "crm_tasks"."is_milestone"));--> statement-breakpoint
ALTER TABLE "task_projects" ADD CONSTRAINT "task_project_scope" CHECK (("task_projects"."campaign_id" is null) = ("task_projects"."department" is null));--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD CONSTRAINT "crm_tasks_completed_by_users_id_fk" FOREIGN KEY ("completed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD CONSTRAINT "crm_tasks_tenant_id_campaign_id_campaigns_tenant_id_id_fk" FOREIGN KEY ("tenant_id","campaign_id") REFERENCES "public"."campaigns"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD CONSTRAINT "task_campaign_project" FOREIGN KEY ("tenant_id","campaign_id","project_id") REFERENCES "public"."task_projects"("tenant_id","campaign_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD CONSTRAINT "task_campaign_milestone" FOREIGN KEY ("tenant_id","campaign_id","milestone_id") REFERENCES "public"."crm_tasks"("tenant_id","campaign_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_projects" ADD CONSTRAINT "task_projects_tenant_id_campaign_id_campaigns_tenant_id_id_fk" FOREIGN KEY ("tenant_id","campaign_id") REFERENCES "public"."campaigns"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Upgrade as a non-bypass owner in the migration transaction. Keep IDs so audit targets still resolve.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['campaign_boards','campaign_tasks','campaign_milestones','campaign_drafts','task_projects','crm_tasks'] LOOP
    EXECUTE format('CREATE POLICY shared_task_upgrade ON public.%I TO %I USING (true) WITH CHECK (true)',t,current_user);
  END LOOP;
END $$;
ALTER TABLE public.crm_tasks DISABLE TRIGGER crm_task_guard;
--> statement-breakpoint
INSERT INTO public.task_projects(tenant_id,id,campaign_id,department,name,created_by,created_at,updated_at,position)
SELECT tenant_id,id,campaign_id,department,initcap(replace(department,'_',' ')) || ' · ' || campaign_id,created_by,created_at,created_at,
  row_number() OVER (PARTITION BY tenant_id,campaign_id ORDER BY created_at,id)-1
FROM public.campaign_boards;
INSERT INTO public.task_projects(tenant_id,campaign_id,department,name,created_by,created_at,updated_at,position)
SELECT d.tenant_id,d.campaign_id,k,initcap(replace(k,'_',' ')) || ' · ' || d.campaign_id,d.created_by,d.finished_at,d.finished_at,ord
FROM public.campaign_drafts d CROSS JOIN LATERAL unnest(d.departments) WITH ORDINALITY AS x(k,ord)
WHERE d.status='finished' ON CONFLICT (tenant_id,campaign_id,department) DO NOTHING;
INSERT INTO public.crm_tasks(tenant_id,id,campaign_id,project_id,is_milestone,title,due_at,status,completed_at,completed_by,version,created_by,created_at,updated_at)
SELECT tenant_id,id,campaign_id,board_id,true,title,due_date::timestamp AT TIME ZONE 'UTC',
  CASE WHEN reached_at IS NULL THEN 'open' ELSE 'done' END,reached_at,reached_by,version,created_by,created_at,updated_at
FROM public.campaign_milestones;
INSERT INTO public.crm_tasks(tenant_id,id,campaign_id,project_id,milestone_id,title,body,status,board_position,assignee_user_id,due_at,
  completed_at,completed_by,version,created_by,created_at,updated_at)
SELECT tenant_id,id,campaign_id,board_id,milestone_id,title,notes,CASE WHEN status='todo' THEN 'open' ELSE status END,position,assignee_id,
  due_date::timestamp AT TIME ZONE 'UTC',completed_at,completed_by,version,created_by,created_at,updated_at FROM public.campaign_tasks;
ALTER TABLE public.crm_tasks ENABLE TRIGGER crm_task_guard;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['campaign_boards','campaign_tasks','campaign_milestones','campaign_drafts','task_projects','crm_tasks'] LOOP
    EXECUTE format('DROP POLICY shared_task_upgrade ON public.%I',t);
  END LOOP;
END $$;
REVOKE INSERT,UPDATE,DELETE ON public.campaign_tasks,public.campaign_milestones,public.campaign_boards FROM harvest_app;
REVOKE UPDATE (board_id,title,due_date,reached_at,reached_by,version,updated_at) ON public.campaign_milestones FROM harvest_app;
REVOKE UPDATE (board_id,milestone_id,title,notes,status,position,assignee_id,due_date,completed_at,completed_by,version,updated_at) ON public.campaign_tasks FROM harvest_app;
GRANT UPDATE (milestone_id) ON public.crm_tasks TO harvest_app;
--> statement-breakpoint
CREATE FUNCTION public.campaign_task_access(t uuid, writing boolean) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT FROM public.workspace_members m WHERE m.tenant_id=t AND t=nullif(current_setting('app.tenant_id',true),'')::uuid
   AND m.user_id=current_setting('app.user_id',true) AND public.access_role(t,m.user_id,'campaigns',m.role_id)
   = ANY(CASE WHEN writing THEN ARRAY['owner','admin','member'] ELSE ARRAY['owner','admin','member','viewer'] END))
$$;
REVOKE ALL ON FUNCTION public.campaign_task_access(uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.campaign_task_access(uuid,boolean) TO harvest_app;
CREATE POLICY department_read ON public.task_projects FOR SELECT TO harvest_app
 USING (campaign_id IS NOT NULL AND public.campaign_task_access(tenant_id,false));
CREATE POLICY department_create ON public.task_projects FOR INSERT TO harvest_app
 WITH CHECK (campaign_id IS NOT NULL AND public.campaign_task_access(tenant_id,true) AND created_by=current_setting('app.user_id',true));
CREATE POLICY department_visibility ON public.task_projects AS RESTRICTIVE FOR SELECT TO harvest_app
 USING (campaign_id IS NULL OR public.campaign_task_access(tenant_id,false));
CREATE POLICY department_edit ON public.task_projects AS RESTRICTIVE FOR UPDATE TO harvest_app
 USING (campaign_id IS NULL OR public.campaign_task_access(tenant_id,true));
CREATE POLICY department_insert ON public.task_projects AS RESTRICTIVE FOR INSERT TO harvest_app
 WITH CHECK (campaign_id IS NULL OR public.campaign_task_access(tenant_id,true));
CREATE POLICY campaign_work_read ON public.crm_tasks AS RESTRICTIVE FOR SELECT TO harvest_app
 USING (campaign_id IS NULL OR public.campaign_task_access(tenant_id,false));
CREATE POLICY campaign_work_edit ON public.crm_tasks AS RESTRICTIVE FOR UPDATE TO harvest_app
 USING (campaign_id IS NULL OR public.campaign_task_access(tenant_id,true));
CREATE POLICY campaign_work_create ON public.crm_tasks AS RESTRICTIVE FOR INSERT TO harvest_app
 WITH CHECK (campaign_id IS NULL OR public.campaign_task_access(tenant_id,true));
--> statement-breakpoint
-- The shared task editor also creates tasks in department projects. Derive scope from the project on both entry points.
CREATE FUNCTION public.link_campaign_task() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE target uuid;
BEGIN
  IF NEW.project_id IS NOT NULL THEN
    SELECT campaign_id INTO target FROM public.task_projects WHERE tenant_id=NEW.tenant_id AND id=NEW.project_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'unavailable project'; END IF;
    IF NEW.campaign_id IS NOT NULL AND NEW.campaign_id IS DISTINCT FROM target THEN RAISE EXCEPTION 'campaign mismatch'; END IF;
    NEW.campaign_id := target;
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
REVOKE ALL ON FUNCTION public.link_campaign_task() FROM PUBLIC,harvest_app;
CREATE TRIGGER task_campaign_link BEFORE INSERT OR UPDATE OF project_id,status,milestone_id,contact_id,company_id,opportunity_id ON public.crm_tasks
 FOR EACH ROW EXECUTE FUNCTION public.link_campaign_task();
