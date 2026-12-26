-- A lesson added with "Add video lesson" stays a video lesson after a reload, link or not. Only the builder reads it; learners see a video only where a link is stored.
-- Table-level grants and row security of catalog_lessons cover the column.
ALTER TABLE "catalog_lessons" ADD COLUMN "video_lesson" boolean DEFAULT false NOT NULL;