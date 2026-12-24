-- Steps once seen done stay done, also after the record behind them is deleted. Number provisional. Each row keeps its existing row policy.
ALTER TABLE "ministry_first_steps" ADD COLUMN "steps_done" jsonb;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "steps_done" jsonb;--> statement-breakpoint
GRANT UPDATE (steps_done) ON public.ministry_first_steps TO harvest_app;--> statement-breakpoint
GRANT SELECT (steps_done) ON public.user_profiles TO harvest_app;
