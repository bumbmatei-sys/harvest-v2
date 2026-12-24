-- The second list ("Next steps") on each Home card, fixed when it starts so it appears once. Number provisional. Each row keeps its existing row policy.
ALTER TABLE "ministry_first_steps" ADD COLUMN "next_steps" jsonb;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "next_steps" jsonb;--> statement-breakpoint
GRANT UPDATE (next_steps) ON public.ministry_first_steps TO harvest_app;--> statement-breakpoint
GRANT SELECT (next_steps) ON public.user_profiles TO harvest_app;
