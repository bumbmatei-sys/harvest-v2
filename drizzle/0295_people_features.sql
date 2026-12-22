ALTER TABLE "workspaces" ADD COLUMN "people_organizations" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "people_pipelines" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- A ministry keeps what it already uses. Organizations: on where at least one organization exists. Pipelines: on for every ministry that is
-- not a church (one without a type included), and for a church with a card or with pipelines of its own: more than one, a changed one, or
-- changed or added stages (the lone default pipeline proves nothing, a visit creates it). These tables force row level security, so the
-- owner lifts it for this one update (as 0174 does) and restores it.
DO $$
BEGIN
  ALTER TABLE public.workspaces NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE public.companies NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE public.opportunities NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE public.crm_pipelines NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE public.audit_logs NO FORCE ROW LEVEL SECURITY;
  UPDATE public.workspaces w SET
    people_organizations = EXISTS (SELECT 1 FROM public.companies c WHERE c.tenant_id = w.tenant_id),
    people_pipelines = w.audience IS DISTINCT FROM 'church'
      OR EXISTS (SELECT 1 FROM public.opportunities o WHERE o.tenant_id = w.tenant_id)
      OR (SELECT count(*) FROM public.crm_pipelines p WHERE p.tenant_id = w.tenant_id) > 1
      OR EXISTS (SELECT 1 FROM public.crm_pipelines p WHERE p.tenant_id = w.tenant_id AND p.version > 1)
      OR EXISTS (SELECT 1 FROM public.audit_logs a WHERE a.tenant_id = w.tenant_id AND a.action <> 'crm.pipeline_seed'
        AND (a.action LIKE 'crm.pipeline\_%' OR a.action LIKE 'crm.stage\_%'));
  ALTER TABLE public.workspaces FORCE ROW LEVEL SECURITY;
  ALTER TABLE public.companies FORCE ROW LEVEL SECURITY;
  ALTER TABLE public.opportunities FORCE ROW LEVEL SECURITY;
  ALTER TABLE public.crm_pipelines FORCE ROW LEVEL SECURITY;
  ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;
END $$;
