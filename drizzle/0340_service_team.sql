-- Service planning part B (U03-15). A service with a team is archived, not deleted: its shifts, their notices and requests point at it.
ALTER TABLE "services" ADD COLUMN "archived_at" timestamp with time zone;
