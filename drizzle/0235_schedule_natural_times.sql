-- Natural posting times (Harvest Mobile M18): a schedule can place queued posts a few minutes after the slot time. Off for existing schedules.
ALTER TABLE "social_schedules" ADD COLUMN "natural" boolean DEFAULT false NOT NULL;
