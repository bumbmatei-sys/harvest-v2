-- Uploads a person started and never finished keep counting against that person, not against the ministry, until they are finished or removed
-- (or thirty days pass). Number provisional.
DO $$
DECLARE definition text := pg_get_functiondef('public.storage_guard()'::regprocedure);
  anchor constant text := 'PERFORM set_config(''app.storage_count'', previous, true);';
BEGIN
  IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN RAISE EXCEPTION 'upload slots: unexpected body of storage_guard'; END IF;
  EXECUTE replace(definition, anchor, $block$IF person IS NOT NULL AND (pg_catalog.to_jsonb(NEW) ->> 'status') = 'pending' AND (
      SELECT count(*) FROM (
        SELECT owner_id AS uploader, status, created_at FROM public.files WHERE NOT social_upload
        UNION ALL SELECT uploader_id, status, created_at FROM public.community_files
        UNION ALL SELECT uploader_id, status, created_at FROM public.community_picture_files
        UNION ALL SELECT uploader_id, status, created_at FROM public.campaign_files
        UNION ALL SELECT uploader_id, status, created_at FROM public.event_files
        UNION ALL SELECT uploader_id, status, created_at FROM public.bio_files
        UNION ALL SELECT uploader_id, status, created_at FROM public.fundraising_files
        UNION ALL SELECT uploader_id, status, created_at FROM public.reading_plan_cover_files
      ) o WHERE o.uploader = person AND o.status = 'pending' AND o.created_at > now() - interval '30 days') >= 100 THEN
    RAISE EXCEPTION 'STORAGE_UNFINISHED_LIMIT' USING ERRCODE = 'P0509';
  END IF;
  $block$ || anchor);
END $$;
