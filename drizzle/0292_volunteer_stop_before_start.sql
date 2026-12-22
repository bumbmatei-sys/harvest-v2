-- A volunteer stopped before their first day of service (usually added by mistake, the same day) ends the day before they started, so they never
-- count as serving. The only change: the end date may be one day earlier than before. No row is changed.
ALTER TABLE "volunteers" DROP CONSTRAINT "volunteer_dates";--> statement-breakpoint
ALTER TABLE "volunteers" ADD CONSTRAINT "volunteer_dates" CHECK ("volunteers"."end_date" >= "volunteers"."start_date" - 1 and length("volunteers"."note") <= 2000);