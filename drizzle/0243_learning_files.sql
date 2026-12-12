ALTER TABLE "catalog_lessons" ADD COLUMN "duration_minutes" integer;--> statement-breakpoint
ALTER TABLE "catalog_lessons" ADD CONSTRAINT "catalog_lesson_duration" CHECK ("catalog_lessons"."duration_minutes" is null or "catalog_lessons"."duration_minutes" between 1 and 1440);
--> statement-breakpoint
-- Extend the current learning and catalogue access functions without replacing later access rules.
DO $$
DECLARE patch record; definition text; updated text;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ('public.catalog_my_learning()', $a$next_lesson uuid; last_done$a$,
      $b$next_lesson uuid; next_title text; next_duration integer; last_done$b$),
    ('public.catalog_my_learning()', $a$SELECT l.id INTO next_lesson FROM$a$,
      $b$SELECT l.id, l.title, l.duration_minutes INTO next_lesson, next_title, next_duration FROM$b$),
    ('public.catalog_my_learning()', $a$'nextLesson', next_lesson,$a$,
      $b$'nextLesson', next_lesson, 'nextLessonTitle', next_title, 'nextLessonDurationMinutes', next_duration,$b$),
    ('public.catalog_access(text,text,uuid)', $a$'metadata','enrol','content','file'$a$,
      $b$'metadata','enrol','content','file','product_resources'$b$),
    ('public.catalog_access(text,text,uuid)', $a$    IF p_action='file' THEN$a$,
      $b$    IF p_action='product_resources' THEN
      IF item.kind = 'download' THEN
        SELECT coalesce(jsonb_agg(jsonb_build_object('fileId', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size)
          ORDER BY l.position, f.id), '[]'::jsonb) INTO result
        FROM public.catalog_files l
        JOIN public.files f ON (f.tenant_id, f.id) = (l.tenant_id, l.file_id)
        WHERE l.tenant_id = item.tenant_id AND l.item_id = item.id
          AND f.visibility = 'private' AND f.status = 'ready' AND NOT f.social_upload;
      END IF;
      EXIT resolve;
    END IF;
    IF p_action='file' THEN
      IF item.kind <> 'download' THEN EXIT resolve; END IF;$b$),
    ('public.catalog_access(text,text,uuid)', $a$jsonb_build_object('key',f.key,'name',f.name)$a$,
      $b$jsonb_build_object('key',f.key,'name',f.name,'mime',f.mime,'size',f.size)$b$),
    ('public.catalog_access(text,text,uuid)', $a$AND l.file_id=p_file
          AND f.visibility='private' AND f.status='ready');$a$,
      $b$AND l.file_id=p_file
          AND f.visibility='private' AND f.status='ready' AND NOT f.social_upload);$b$),
    ('public.catalog_access(text,text,uuid)', $a$'sectionId',l.section_id,$a$,
      $b$'sectionId',l.section_id,'durationMinutes',l.duration_minutes,$b$)
  ) AS patches(signature, old, replacement) LOOP
    definition := pg_get_functiondef(patch.signature::regprocedure);
    IF length(definition) - length(replace(definition, patch.old, '')) <> length(patch.old) THEN
      RAISE EXCEPTION 'expected one learning or file insertion point in %', patch.signature;
    END IF;
    updated := replace(definition, patch.old, patch.replacement);
    EXECUTE updated;
  END LOOP;
END $$;
--> statement-breakpoint
-- One application read. Reuse the two account lists for ordering and limits, and
-- the scoped asset reads for access and visibility. This function adds no table grants.
CREATE FUNCTION public.catalog_my_resources() RETURNS jsonb
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  WITH items AS MATERIALIZED (
    SELECT 'lesson' AS source, item, position
    FROM jsonb_array_elements(public.catalog_my_learning()) WITH ORDINALITY AS courses(item, position)
    UNION ALL
    SELECT 'product', item, position
    FROM jsonb_array_elements(public.catalog_my_purchases()) WITH ORDINALITY AS products(item, position)
    WHERE item->>'kind' = 'download'
  )
  SELECT coalesce(jsonb_agg(
    jsonb_build_object('source', i.source, 'slug', i.item->>'slug', 'itemTitle', i.item->>'title',
      'lessonId', null, 'lessonTitle', null) || a.resource
    ORDER BY i.source, i.position, a.position
  ), '[]'::jsonb)
  FROM items i
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE i.source WHEN 'lesson' THEN public.catalog_assets(i.item->>'slug', 'resources', NULL, NULL)
      ELSE public.catalog_access(i.item->>'slug', 'product_resources', NULL) END
  ) WITH ORDINALITY AS a(resource, position);
$$;
REVOKE ALL ON FUNCTION public.catalog_my_resources() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalog_my_resources() TO harvest_app;
