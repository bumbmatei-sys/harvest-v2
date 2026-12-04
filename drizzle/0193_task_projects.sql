-- Tasks T1a (spec docs/superpowers/specs/2026-12-04-tasks-in-depth-design.md, sections 4, 5 and 8). Hand-written; the snapshot was generated from
-- src/db/schema.ts. Projects, an In progress status, board order, repeat with one open occurrence per series, subtasks, and the move of Tasks
-- to the Office area's Tasks sub-grant with every existing CRM grant copied so nobody gains or loses task access.

-- 1. Projects. Archived, never deleted. Unique active name per ministry, case-insensitive.
CREATE TABLE "task_projects" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"color" text DEFAULT 'accent-support-1' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "task_projects_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "task_project_name" CHECK (length(btrim("task_projects"."name")) between 1 and 80 and "task_projects"."name" = btrim("task_projects"."name")),
	CONSTRAINT "task_project_color" CHECK ("task_projects"."color" in ('accent-support-1', 'accent-support-2', 'accent-support-3')),
	CONSTRAINT "task_project_position" CHECK ("task_projects"."position" >= 0),
	CONSTRAINT "task_project_version" CHECK ("task_projects"."version" >= 1)
);--> statement-breakpoint
ALTER TABLE "task_projects" ADD CONSTRAINT "task_projects_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_projects" ADD CONSTRAINT "task_projects_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "task_projects_active_name_idx" ON "task_projects" USING btree ("tenant_id",lower("name")) WHERE "task_projects"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "task_projects_order_idx" ON "task_projects" USING btree ("tenant_id","position");--> statement-breakpoint

-- 2. crm_tasks: In progress (stored `open` keeps meaning To do, so no row is rewritten), project, board order, repeat and series.
ALTER TABLE "crm_tasks" DROP CONSTRAINT "crm_task_status";--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD CONSTRAINT "crm_task_status" CHECK ("crm_tasks"."status" in ('open', 'in_progress', 'done'));--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD COLUMN "board_position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD COLUMN "repeat" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD COLUMN "series_id" uuid;--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD CONSTRAINT "crm_tasks_project_fk" FOREIGN KEY ("tenant_id","project_id") REFERENCES "public"."task_projects"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD CONSTRAINT "crm_task_board_position" CHECK ("crm_tasks"."board_position" >= 0);--> statement-breakpoint
-- A repeating task has a due date and a series. The first task's series_id is its own id; later occurrences copy it.
ALTER TABLE "crm_tasks" ADD CONSTRAINT "crm_task_repeat" CHECK ("crm_tasks"."repeat" in ('none', 'daily', 'weekly', 'monthly') and ("crm_tasks"."repeat" = 'none' or ("crm_tasks"."due_at" is not null and "crm_tasks"."series_id" is not null)));--> statement-breakpoint
CREATE INDEX "crm_tasks_board_idx" ON "crm_tasks" USING btree ("tenant_id","project_id","status","board_position");--> statement-breakpoint
-- One open occurrence per series: reopening a completed occurrence while the next one is open is refused (the server answers 409).
CREATE UNIQUE INDEX "crm_tasks_series_open_idx" ON "crm_tasks" USING btree ("tenant_id","series_id") WHERE "crm_tasks"."status" <> 'done' and "crm_tasks"."archived_at" is null;--> statement-breakpoint

-- 3. Subtasks: a checklist saved with the task (the full list replaces the old one under the task's version). At most 50 per task (server).
CREATE TABLE "crm_task_subtasks" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"title" text NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"done_at" timestamp with time zone,
	"done_by" text,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "crm_task_subtasks_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "crm_task_subtask_title" CHECK (length(btrim("crm_task_subtasks"."title")) between 1 and 200 and "crm_task_subtasks"."title" = btrim("crm_task_subtasks"."title")),
	CONSTRAINT "crm_task_subtask_done" CHECK ("crm_task_subtasks"."done" = ("crm_task_subtasks"."done_at" is not null) and "crm_task_subtasks"."done" = ("crm_task_subtasks"."done_by" is not null)),
	CONSTRAINT "crm_task_subtask_position" CHECK ("crm_task_subtasks"."position" >= 0)
);--> statement-breakpoint
ALTER TABLE "crm_task_subtasks" ADD CONSTRAINT "crm_task_subtasks_done_by_users_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_task_subtasks" ADD CONSTRAINT "crm_task_subtasks_task_fk" FOREIGN KEY ("tenant_id","task_id") REFERENCES "public"."crm_tasks"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "crm_task_subtasks_task_idx" ON "crm_task_subtasks" USING btree ("tenant_id","task_id","position");--> statement-breakpoint

-- 4. Tasks move to Office as a Tasks sub-grant (founder decision, 4 Dec). An Office grant also opens mail, calendar, files and docs, so it cannot express
--    "tasks only": `tasks` is its own grantable area, shown under Office, and an Office grant alone gives no tasks. Every collaborator's CRM grant is copied to
--    Tasks at the same level (crm=view -> tasks=view, crm=manage -> tasks=manage), and pending invitations carry the same copy, so nobody gains or loses task
--    access and no other Office feature widens. The CRM grant itself is unchanged (it still opens people, organizations and deals).
ALTER TABLE "workspace_member_access" DROP CONSTRAINT "workspace_member_access_area";--> statement-breakpoint
ALTER TABLE "workspace_member_access" ADD CONSTRAINT "workspace_member_access_area" CHECK ("workspace_member_access"."area" in ('crm','giving','campaigns','communities','catalog','social','newsletter','website','office','connect','settings','volunteers','tasks'));--> statement-breakpoint
DO $$
DECLARE def text; updated text;
  needle constant text := $old$'connect','settings','volunteers'$old$;
  replacement constant text := $new$'connect','settings','volunteers','tasks'$new$;
BEGIN
  def := pg_get_functiondef('public.access_grants_text(text,jsonb)'::regprocedure);
  updated := replace(def, needle, replacement);
  IF length(updated) - length(def) <> length(replacement) - length(needle) THEN
    RAISE EXCEPTION 'Expected one area list in access_grants_text';
  END IF;
  EXECUTE updated;
END $$;--> statement-breakpoint
-- The grant tables accept writes from their owner only for the tenant named in app.access_tenant (0113), so the copy runs one ministry at a time.
DO $$
DECLARE t uuid; previous text := coalesce(current_setting('app.access_tenant', true), '');
BEGIN
  FOR t IN SELECT tenant_id FROM public.workspace_member_access WHERE area = 'crm'
    UNION SELECT tenant_id FROM public.workspace_invitations WHERE status = 'pending' AND grants ? 'crm' LOOP
    PERFORM set_config('app.access_tenant', t::text, true);
    INSERT INTO public.workspace_member_access (tenant_id, user_id, area, level, granted_by, updated_at)
      SELECT a.tenant_id, a.user_id, 'tasks', a.level, a.granted_by, a.updated_at FROM public.workspace_member_access a WHERE a.tenant_id = t AND a.area = 'crm'
      ON CONFLICT (tenant_id, user_id, area) DO NOTHING;
    UPDATE public.workspace_invitations SET grants = grants || jsonb_build_object('tasks', grants ->> 'crm')
      WHERE tenant_id = t AND status = 'pending' AND grants ? 'crm' AND NOT grants ? 'tasks';
  END LOOP;
  PERFORM set_config('app.access_tenant', previous, true);
END $$;--> statement-breakpoint

-- 5. Row-level security for the new tables, through access_role and the Tasks sub-grant. Readers: owner, admin, member, viewer and a collaborator with
--    Tasks at view or manage. Writers: owner, admin, member and a collaborator with Tasks at manage. Guests never.
--    crm_tasks keeps its tenant policy (tightening it is a separate hardening PR); the server checks tasks:read / tasks:write for every route.
CREATE FUNCTION public.task_access(p_tenant uuid, p_write boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM public.workspace_members m
    WHERE m.tenant_id = p_tenant AND m.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
      AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND public.access_role(m.tenant_id, m.user_id, 'tasks', m.role_id)
        = ANY (CASE WHEN p_write THEN ARRAY['owner', 'admin', 'member'] ELSE ARRAY['owner', 'admin', 'member', 'viewer'] END))
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.task_access(uuid, boolean) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.task_access(uuid, boolean) TO harvest_app;--> statement-breakpoint
ALTER TABLE public.task_projects ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.task_projects FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.crm_task_subtasks ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.crm_task_subtasks FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY task_projects_read ON public.task_projects FOR SELECT TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND public.task_access(tenant_id, false));--> statement-breakpoint
CREATE POLICY task_projects_insert ON public.task_projects FOR INSERT TO harvest_app
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND public.task_access(tenant_id, true)
    AND created_by = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY task_projects_update ON public.task_projects FOR UPDATE TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND public.task_access(tenant_id, true))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND public.task_access(tenant_id, true));--> statement-breakpoint
CREATE POLICY crm_task_subtasks_read ON public.crm_task_subtasks FOR SELECT TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND public.task_access(tenant_id, false));--> statement-breakpoint
CREATE POLICY crm_task_subtasks_insert ON public.crm_task_subtasks FOR INSERT TO harvest_app
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND public.task_access(tenant_id, true)
    AND (done_by IS NULL OR done_by = nullif(current_setting('app.user_id', true), '')));--> statement-breakpoint
CREATE POLICY crm_task_subtasks_update ON public.crm_task_subtasks FOR UPDATE TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND public.task_access(tenant_id, true))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND public.task_access(tenant_id, true));--> statement-breakpoint
CREATE POLICY crm_task_subtasks_delete ON public.crm_task_subtasks FOR DELETE TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND public.task_access(tenant_id, true));--> statement-breakpoint
-- Column grants only. Projects are archived (no DELETE); subtasks are replaced as a list (DELETE allowed). crm_tasks gains the four new columns.
REVOKE ALL ON public.task_projects, public.crm_task_subtasks FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT ON public.task_projects TO harvest_app;--> statement-breakpoint
GRANT UPDATE (name, color, position, archived_at, updated_at, version) ON public.task_projects TO harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.crm_task_subtasks TO harvest_app;--> statement-breakpoint
GRANT UPDATE (title, done, done_at, done_by, position) ON public.crm_task_subtasks TO harvest_app;--> statement-breakpoint
GRANT UPDATE (project_id, board_position, repeat, series_id) ON public.crm_tasks TO harvest_app;
