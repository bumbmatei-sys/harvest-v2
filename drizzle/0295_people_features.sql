ALTER TABLE "workspaces" ADD COLUMN "people_organizations" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "people_pipelines" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- A ministry that already uses a feature keeps it: Organizations where at least one organization exists, Pipelines where at least one card
-- exists. These tables force row level security, so the owner lifts it for this one update (as 0174 does) and restores it.
DO $$
BEGIN
  ALTER TABLE public.workspaces NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE public.companies NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE public.opportunities NO FORCE ROW LEVEL SECURITY;
  UPDATE public.workspaces w SET
    people_organizations = EXISTS (SELECT 1 FROM public.companies c WHERE c.tenant_id = w.tenant_id),
    people_pipelines = EXISTS (SELECT 1 FROM public.opportunities o WHERE o.tenant_id = w.tenant_id);
  ALTER TABLE public.workspaces FORCE ROW LEVEL SECURITY;
  ALTER TABLE public.companies FORCE ROW LEVEL SECURITY;
  ALTER TABLE public.opportunities FORCE ROW LEVEL SECURITY;
END $$;
