-- An event takes at most 10 cover uploads that are not finished. Uploads abandoned by a dropped connection kept counting until a clean-up that is not
-- running, and the event could take no cover any more. A new upload now first retires this event's own pending uploads whose 5-minute permission to
-- send ran out an hour ago, and queues their files for the existing cover clean-up. The record stays until that removes the file with it.
CREATE OR REPLACE FUNCTION public.events_cap_pending_covers() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE stale record; payload jsonb;
BEGIN
  IF NEW.status IN ('pending','uploaded') AND NEW.retired_at IS NULL THEN
    PERFORM 1 FROM public.events WHERE tenant_id=NEW.tenant_id AND id=NEW.event_id FOR UPDATE;
    -- The update reads the row again under its lock: one that was confirmed meanwhile is no longer pending and stays.
    FOR stale IN UPDATE public.event_files SET retired_at=clock_timestamp()
      WHERE tenant_id=NEW.tenant_id AND event_id=NEW.event_id AND status='pending' AND retired_at IS NULL
        AND created_at<clock_timestamp()-interval '65 minutes'
      RETURNING id
    LOOP
      payload:=jsonb_build_object('eventId',NEW.event_id,'fileId',stale.id);
      INSERT INTO public.outbox_events(tenant_id,kind,idempotency_key,fingerprint,payload,scheduled_for)
        VALUES(NEW.tenant_id,'events.cover_cleanup','events.cover_cleanup:' || stale.id::text,
          encode(sha256(convert_to(payload::text,'UTF8')),'hex'),payload,clock_timestamp())
        ON CONFLICT DO NOTHING;
    END LOOP;
    IF (SELECT count(*) FROM public.event_files WHERE tenant_id=NEW.tenant_id AND event_id=NEW.event_id
        AND status IN ('pending','uploaded') AND retired_at IS NULL) >= 10 THEN
      RAISE EXCEPTION 'too many pending event cover uploads' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.events_cap_pending_covers() FROM PUBLIC, harvest_app;
