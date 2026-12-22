ALTER TABLE "ministry_locations" ADD COLUMN "latitude" double precision;--> statement-breakpoint
ALTER TABLE "ministry_locations" ADD COLUMN "longitude" double precision;--> statement-breakpoint
CREATE INDEX "ministry_locations_public_pin" ON "ministry_locations" USING btree ("latitude","longitude") WHERE "ministry_locations"."latitude" is not null and "ministry_locations"."visibility" = 'public';--> statement-breakpoint
ALTER TABLE "ministry_locations" ADD CONSTRAINT "ministry_location_pin" CHECK (("ministry_locations"."latitude" is null) = ("ministry_locations"."longitude" is null) and coalesce("ministry_locations"."latitude" between -90 and 90, true) and coalesce("ministry_locations"."longitude" between -180 and 180, true));
--> statement-breakpoint
-- Church coordinates. A pin says where people should go, so only the ministry owner places or moves one, whatever the client sends.
-- Admins and website managers can still clear it (they can already remove the whole location).
CREATE FUNCTION public.ministry_location_pin_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user = 'harvest_app' AND NEW.latitude IS NOT NULL
     AND (TG_OP = 'INSERT' OR ROW(NEW.latitude, NEW.longitude) IS DISTINCT FROM ROW(OLD.latitude, OLD.longitude))
     AND public.ministry_profile_role(NEW.tenant_id) IS DISTINCT FROM 'owner'
  THEN RAISE insufficient_privilege; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ministry_location_pin BEFORE INSERT OR UPDATE ON public.ministry_locations
  FOR EACH ROW EXECUTE FUNCTION public.ministry_location_pin_guard();
--> statement-breakpoint
-- The public ministry page never carries coordinates. Only the church directory, which lists opted-in and verified churches, may show a pin.
DO $$
DECLARE original text; patched text; anchor text := '- ''created_at''';
BEGIN
  original := pg_catalog.pg_get_functiondef('public.ministry_public_profile(uuid,text)'::regprocedure);
  patched := pg_catalog.replace(original, anchor, anchor || ' - ''latitude'' - ''longitude''');
  IF pg_catalog.length(patched) - pg_catalog.length(original) <> pg_catalog.length(' - ''latitude'' - ''longitude''') THEN
    RAISE EXCEPTION 'Expected one location projection in ministry_public_profile';
  END IF;
  EXECUTE patched;
END $$;
