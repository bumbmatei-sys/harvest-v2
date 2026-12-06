-- 0212: two optional lesson fields, Scripture (a reference and passage, plain text, at most 2000 characters) and an outline (1 to 30 ordered short
-- points). Row security and grants are those of catalog_lessons (table-level, 0061 and 0130): authors write them with the lesson, and learners read them
-- only through catalog_access 'content', which sends published lessons of an item the caller holds an active grant for (members-only shelf rules included).
ALTER TABLE "catalog_lessons" ADD COLUMN "scripture" text;--> statement-breakpoint
ALTER TABLE "catalog_lessons" ADD COLUMN "outline" text[];--> statement-breakpoint
ALTER TABLE "catalog_lessons" ADD CONSTRAINT "catalog_lesson_scripture" CHECK ("catalog_lessons"."scripture" is null or length(trim("catalog_lessons"."scripture")) between 1 and 2000);--> statement-breakpoint
ALTER TABLE "catalog_lessons" ADD CONSTRAINT "catalog_lesson_outline" CHECK ("catalog_lessons"."outline" is null or (array_ndims("catalog_lessons"."outline") = 1 and cardinality("catalog_lessons"."outline") between 1 and 30
    and array_position("catalog_lessons"."outline", null) is null and octet_length(array_to_string("catalog_lessons"."outline", '')) <= 24000));--> statement-breakpoint
-- The learner read: each published lesson also carries its scripture and outline (null when the lesson has none). Patched in place (the 0154 pattern):
-- exactly one lesson projection is extended, nothing else changes.
DO $$
DECLARE def text; patched text;
  anchor constant text := $old$'video',CASE WHEN l.video_provider IS NULL THEN NULL ELSE jsonb_build_object('provider',l.video_provider,'id',l.video_id) END) ORDER BY l.position)$old$;
  added constant text := $new$'video',CASE WHEN l.video_provider IS NULL THEN NULL ELSE jsonb_build_object('provider',l.video_provider,'id',l.video_id) END,
          'scripture',l.scripture,'outline',to_jsonb(l.outline)) ORDER BY l.position)$new$;
BEGIN
  def := pg_catalog.pg_get_functiondef('public.catalog_access(text,text,uuid)'::regprocedure);
  patched := pg_catalog.replace(def, anchor, added);
  IF pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(added) - pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'catalog_access: expected exactly one lesson projection';
  END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_access(text,text,uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_access(text,text,uuid) TO harvest_app;
