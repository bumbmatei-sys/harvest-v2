-- The personal Home's "First steps": 'shown' for an account that began with this first run, 'hidden' once its owner hides it. Null for every account from
-- before, which never sees the card. user_profiles is read through column grants, so the new column needs its own SELECT grant.
ALTER TABLE "user_profiles" ADD COLUMN "first_steps" text;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profile_first_steps" CHECK ("user_profiles"."first_steps" is null or "user_profiles"."first_steps" in ('shown', 'hidden'));--> statement-breakpoint
GRANT SELECT (first_steps) ON public.user_profiles TO harvest_app;
