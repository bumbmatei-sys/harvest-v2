ALTER TABLE "user_profiles" ADD COLUMN "personal_welcome_closed_at" timestamp with time zone;--> statement-breakpoint
-- The app role may read the new column (0034 grants write at table level; row-level security keeps it to the person's own row).
GRANT SELECT (personal_welcome_closed_at) ON public.user_profiles TO harvest_app;--> statement-breakpoint
-- People who already have a profile never see the card. The table forces row-level security, so the owner lifts it for this one update.
ALTER TABLE public.user_profiles NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
UPDATE public.user_profiles SET personal_welcome_closed_at = now();--> statement-breakpoint
ALTER TABLE public.user_profiles FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Download my data carries it with the account. Account deletion already removes the whole profile row.
DO $$
DECLARE definition text; patched text;
BEGIN
  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$'onboardingSkippedAt', p.onboarding_skipped_at)$p$, $p$'onboardingSkippedAt', p.onboarding_skipped_at, 'homeWelcomeClosedAt', p.personal_welcome_closed_at)$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing welcome export anchor'; END IF;
  EXECUTE patched;
END $$;
