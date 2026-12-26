ALTER TABLE "user_profiles" ADD COLUMN "country" text;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profile_country" CHECK ("user_profiles"."country" is null or length("user_profiles"."country") between 1 and 100);--> statement-breakpoint
-- user_profiles is read through column grants (0238 hides the calendar hash), so the new column needs its own SELECT grant. Writes go through the existing table-level UPDATE.
GRANT SELECT (country) ON public.user_profiles TO harvest_app;
