-- The same CSV twice added every name-only row again. An import keeps a fingerprint of its file (set once, at upload) and the person's choice to add
-- such rows again all the same. Nothing reads them until the import screen does.
ALTER TABLE "crm_imports" ADD COLUMN "file_hash" text;--> statement-breakpoint
ALTER TABLE "crm_imports" ADD COLUMN "add_again" boolean DEFAULT false NOT NULL;--> statement-breakpoint
GRANT UPDATE (add_again) ON public.crm_imports TO harvest_app;
