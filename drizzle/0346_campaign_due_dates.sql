-- 0248 stored a moved campaign task's or milestone's due day as midnight UTC. A day is stored as its last minute in the ministry's time zone, so the
-- moved rows read a day early west of UTC and count as overdue for the whole due day everywhere else. Only rows still holding exactly what 0248 wrote
-- are rewritten. A ministry whose zone name the database does not know is left as it is and reported.
-- Temporary migration-owner policies also work under FORCE RLS.
LOCK TABLE public.crm_tasks IN SHARE ROW EXCLUSIVE MODE;
CREATE POLICY due_fix ON public.crm_tasks TO CURRENT_USER USING (true) WITH CHECK (true);
CREATE POLICY due_fix ON public.campaign_tasks FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY due_fix ON public.campaign_milestones FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY due_fix ON public.workspaces FOR SELECT TO CURRENT_USER USING (true);
--> statement-breakpoint
DO $$
DECLARE skipped bigint;
BEGIN
  WITH old AS (
    SELECT tenant_id, id, due_date FROM public.campaign_tasks WHERE due_date IS NOT NULL
    UNION ALL
    SELECT tenant_id, id, due_date FROM public.campaign_milestones WHERE due_date IS NOT NULL
  )
  UPDATE public.crm_tasks t
     SET due_at = ((o.due_date + 1)::timestamp AT TIME ZONE w.time_zone) - interval '1 minute'
    FROM old o
    JOIN public.workspaces w ON w.tenant_id = o.tenant_id
    JOIN pg_catalog.pg_timezone_names z ON z.name = w.time_zone
   WHERE t.tenant_id = o.tenant_id AND t.id = o.id AND t.due_at = o.due_date::timestamp AT TIME ZONE 'UTC';

  SELECT count(*) INTO skipped
    FROM public.crm_tasks t
    JOIN public.workspaces w ON w.tenant_id = t.tenant_id
    JOIN (SELECT tenant_id, id, due_date FROM public.campaign_tasks
          UNION ALL SELECT tenant_id, id, due_date FROM public.campaign_milestones) o ON o.tenant_id = t.tenant_id AND o.id = t.id
   WHERE t.due_at = o.due_date::timestamp AT TIME ZONE 'UTC'
     AND NOT EXISTS (SELECT FROM pg_catalog.pg_timezone_names z WHERE z.name = w.time_zone);
  IF skipped > 0 THEN RAISE WARNING 'campaign due dates: % rows left, their ministry time zone is unknown to the database', skipped; END IF;
END $$;
--> statement-breakpoint
DROP POLICY due_fix ON public.crm_tasks;
DROP POLICY due_fix ON public.campaign_tasks;
DROP POLICY due_fix ON public.campaign_milestones;
DROP POLICY due_fix ON public.workspaces;
