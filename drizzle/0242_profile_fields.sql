ALTER TABLE "user_profiles" ADD COLUMN "bio" text;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "time_zone" text;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profile_bio" CHECK (length("user_profiles"."bio") between 1 and 500);--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profile_time_zone" CHECK (length("user_profiles"."time_zone") between 1 and 64);
--> statement-breakpoint
-- Preserve the column-level restriction on community_calendar_hash from 0238.
GRANT SELECT (bio, time_zone) ON public.user_profiles TO harvest_app;
--> statement-breakpoint
DO $$ DECLARE definition text; patched text;
  anchor constant text := $anchor$'cityRegion', p.city_region$anchor$;
  addition constant text := $fields$, 'bio', p.bio, 'timeZone', p.time_zone$fields$;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, anchor, anchor || addition);
  IF pg_catalog.length(patched) - pg_catalog.length(definition) <> pg_catalog.length(addition) THEN
    RAISE EXCEPTION 'account_export: expected one profile insertion point';
  END IF;
  EXECUTE patched;
END $$;
