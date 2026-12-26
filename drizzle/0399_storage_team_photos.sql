-- U01-12: the trip team's photos (0393) are stored in the database and count toward the same limits.
DO $$ BEGIN
  EXECUTE format('CREATE POLICY storage_count_read ON public.blog_team_photos FOR SELECT TO %I USING (current_setting(''app.storage_count'', true) = ''on'')', current_user);
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.storage_objects() RETURNS TABLE (tenant_id uuid, uploader text, size bigint, created_at timestamptz, counts boolean)
-- No SET search_path here: with it Postgres cannot fold the function into the query and reads every ministry's files. It runs with the caller's rights and names every table with its schema.
LANGUAGE sql STABLE AS $$
  SELECT o.tenant_id, o.uploader, o.size, o.created_at,
    CASE WHEN o.status = 'pending' THEN o.created_at > now() - interval '1 day'
      WHEN o.status = 'quarantined' THEN o.created_at > now() - interval '30 days'
      WHEN o.retired_at IS NOT NULL THEN o.retired_at > now() - interval '30 days'
      ELSE true END
  FROM (
    SELECT tenant_id, owner_id AS uploader, size::bigint, created_at, status, social_retired_at AS retired_at FROM public.files
    UNION ALL SELECT tenant_id, uploader_id, size::bigint, created_at, status, NULL FROM public.community_files
    UNION ALL SELECT tenant_id, uploader_id, size::bigint, created_at, status, retired_at FROM public.community_picture_files
    UNION ALL SELECT tenant_id, uploader_id, size::bigint, created_at, status, retired_at FROM public.campaign_files
    UNION ALL SELECT tenant_id, uploader_id, size::bigint, created_at, status, retired_at FROM public.event_files
    UNION ALL SELECT tenant_id, uploader_id, size::bigint, created_at, status, retired_at FROM public.bio_files
    UNION ALL SELECT tenant_id, uploader_id, size::bigint, created_at, status, retired_at FROM public.fundraising_files
    UNION ALL SELECT tenant_id, uploader_id, size::bigint, created_at, status, NULL FROM public.reading_plan_cover_files
    -- A trip photo's bytes are in the database itself (0393); it counts until it is removed.
    UNION ALL SELECT tenant_id, user_id, octet_length(bytes)::bigint, created_at, 'ready', NULL FROM public.blog_team_photos
  ) AS o
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.storage_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.storage_count', true), '');
  person text := coalesce(pg_catalog.to_jsonb(NEW) ->> 'uploader_id', pg_catalog.to_jsonb(NEW) ->> 'owner_id', pg_catalog.to_jsonb(NEW) ->> 'user_id');
  incoming bigint;
  cap record;
  used numeric;
  today bigint;
  place text := CASE TG_TABLE_NAME WHEN 'community_picture_files' THEN 'community_id' WHEN 'campaign_files' THEN 'draft_id'
    WHEN 'event_files' THEN 'event_id' WHEN 'bio_files' THEN 'page_id' WHEN 'fundraising_files' THEN 'fundraising_id' END;
  replaces boolean := false;
BEGIN
  -- Separate statements: each names a column only one kind of table has.
  IF TG_TABLE_NAME = 'blog_team_photos' THEN incoming := octet_length(NEW.bytes); ELSE incoming := NEW.size; END IF;
  SELECT * INTO cap FROM public.storage_limit_values();
  -- One upload at a time per ministry and per person, so two together cannot both fit the last place.
  PERFORM pg_advisory_xact_lock(hashtextextended('storage:' || NEW.tenant_id::text, 0));
  IF person IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtextextended('storage-person:' || person, 0)); END IF;
  PERFORM set_config('app.storage_count', 'on', true);
  SELECT coalesce(sum(o.size), 0) INTO used FROM public.storage_objects() o WHERE o.tenant_id = NEW.tenant_id AND o.counts;
  SELECT count(*) INTO today FROM public.storage_objects() o WHERE o.uploader = person AND o.created_at > now() - interval '1 day';
  -- A full ministry can still change a picture: the new one is no larger than the one now in that place (a link page's gallery only adds).
  IF place IS NOT NULL AND used + incoming > cap.ministry_bytes THEN
    EXECUTE format('SELECT EXISTS (SELECT FROM public.%I o WHERE o.tenant_id = $1 AND o.%I::text = $2 AND o.status = ''ready'' AND o.retired_at IS NULL AND o.size >= $3%s)',
        TG_TABLE_NAME, place, CASE WHEN TG_TABLE_NAME = 'bio_files' THEN ' AND o.kind = $4 AND o.kind <> ''gallery''' ELSE '' END)
      INTO replaces USING NEW.tenant_id, pg_catalog.to_jsonb(NEW) ->> place, incoming, pg_catalog.to_jsonb(NEW) ->> 'kind';
  END IF;
  PERFORM set_config('app.storage_count', previous, true);
  IF today >= cap.person_files_per_day THEN RAISE EXCEPTION 'STORAGE_PERSON_DAY_LIMIT' USING ERRCODE = 'P0508'; END IF;
  IF used + incoming > cap.ministry_bytes AND NOT replaces THEN RAISE EXCEPTION 'STORAGE_MINISTRY_LIMIT' USING ERRCODE = 'P0507'; END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER z_storage_guard BEFORE INSERT ON public.blog_team_photos FOR EACH ROW EXECUTE FUNCTION public.storage_guard();
