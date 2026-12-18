ALTER TABLE "ministry_expenses" ADD COLUMN "recorded_by" text;--> statement-breakpoint
ALTER TABLE "ministry_expenses" ADD COLUMN "payee" text;--> statement-breakpoint
ALTER TABLE "ministry_expenses" ADD COLUMN "reference" text;--> statement-breakpoint
ALTER TABLE "ministry_expenses" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "ministry_expenses" ADD CONSTRAINT "ministry_expenses_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Temporary migration-owner policies also work under FORCE RLS.
LOCK TABLE public.campaign_expenses IN ACCESS EXCLUSIVE MODE;
CREATE POLICY move_read ON public.campaign_expenses FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY move_write ON public.ministry_expenses FOR INSERT TO CURRENT_USER WITH CHECK (true);
ALTER TABLE public.ministry_expenses DISABLE TRIGGER ministry_expense_guard;
INSERT INTO public.ministry_expenses
  (tenant_id,id,campaign_id,spent_on,category,amount_cents,currency,note,payee,reference,recorded_by,version,created_at,idempotency_key,fingerprint)
SELECT tenant_id,id,campaign_id,spent_on,category,amount_cents,currency,description,payee,reference,recorded_by,version,created_at,'legacy:'||id,'legacy:'||id
FROM public.campaign_expenses;
ALTER TABLE public.ministry_expenses ENABLE TRIGGER ministry_expense_guard;
DROP POLICY move_read ON public.campaign_expenses;
DROP POLICY move_write ON public.ministry_expenses;
REVOKE ALL ON public.campaign_expenses FROM harvest_app;
GRANT SELECT ON public.campaign_expenses TO harvest_app;
DROP POLICY campaign_expenses_create ON public.campaign_expenses;
DROP POLICY campaign_expenses_update ON public.campaign_expenses;
DROP POLICY campaign_expenses_delete ON public.campaign_expenses;
DROP POLICY campaign_expenses_totals_definer ON public.campaign_expenses;
GRANT UPDATE (payee, reference) ON public.ministry_expenses TO harvest_app;
CREATE POLICY recorder ON public.ministry_expenses AS RESTRICTIVE FOR INSERT TO harvest_app
  WITH CHECK (recorded_by = nullif(current_setting('app.user_id', true),''));
--> statement-breakpoint
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['ministry_expenses','campaign_drafts'] LOOP
    EXECUTE format($p$CREATE POLICY budget_summary ON public.%I FOR SELECT TO %I
      USING (tenant_id = nullif(current_setting('app.campaign_budget_tenant', true), '')::uuid
         AND tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$p$, tbl, current_user);
  END LOOP;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.campaign_budget_totals_scoped(p_tenant uuid, p_campaign uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE unit text; actor text := nullif(current_setting('app.user_id', true), ''); stored_role text; result jsonb; missing jsonb := '{"outcome":"not_found"}';
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR p_campaign IS NULL OR p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid THEN RETURN missing; END IF;
  SELECT w.role_id INTO stored_role FROM public.workspace_members w WHERE w.tenant_id = p_tenant AND w.user_id = actor;
  IF stored_role IS NULL OR coalesce(public.access_role(p_tenant, actor, 'campaigns', stored_role), '') NOT IN ('owner', 'admin', 'member', 'viewer') THEN RETURN missing; END IF;
  PERFORM 1 FROM public.campaigns c WHERE c.tenant_id = p_tenant AND c.id = p_campaign;
  IF NOT FOUND THEN RETURN missing; END IF;
  SELECT coalesce((SELECT budget->>'currency' FROM public.campaign_drafts WHERE tenant_id=p_tenant AND campaign_id=p_campaign),'USD') INTO unit;
  WITH planned AS (
    SELECT l.category, l.planned_cents FROM public.campaign_budget_lines l WHERE l.tenant_id = p_tenant AND l.campaign_id = p_campaign
  ), spent AS (
    SELECT CASE WHEN e.category IN ('venue', 'equipment_production', 'marketing_media', 'printing_materials', 'travel_transport', 'accommodation', 'hospitality_food', 'volunteers_staff', 'security_medical', 'administration', 'other') THEN e.category ELSE 'other' END AS category, sum(e.amount_cents) AS cents, count(*) AS n FROM public.ministry_expenses e WHERE e.tenant_id = p_tenant AND e.campaign_id = p_campaign AND e.voided_at IS NULL AND e.currency = unit GROUP BY 1
  ), categories AS (
    SELECT coalesce(p.category, s.category) AS category, p.planned_cents, coalesce(s.cents, 0) AS cents, coalesce(s.n, 0) AS n
    FROM planned p FULL JOIN spent s ON s.category = p.category
  )
  SELECT pg_catalog.jsonb_build_object('outcome', 'ok',
    'categories', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('category', q.category, 'planned', q.planned_cents IS NOT NULL,
      'plannedCents', coalesce(q.planned_cents, 0)::text, 'spentCents', q.cents::text, 'remainingCents', (coalesce(q.planned_cents, 0) - q.cents)::text,
      'expenseCount', q.n::int) ORDER BY q.category), '[]'::jsonb),
    'totals', pg_catalog.jsonb_build_object('plannedCents', coalesce(sum(q.planned_cents), 0)::text, 'spentCents', coalesce(sum(q.cents), 0)::text,
      'remainingCents', (coalesce(sum(q.planned_cents), 0) - coalesce(sum(q.cents), 0))::text, 'expenseCount', coalesce(sum(q.n), 0)::int))
  INTO result FROM categories q;
  RETURN result;
END $$;
