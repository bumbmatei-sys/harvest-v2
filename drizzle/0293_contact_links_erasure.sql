-- Erasing a person re-keys contacts.id to a tombstone, and a merge erases the source. Two references had nothing that moved or cleared them, so
-- the database refused both actions: volunteer team membership (0143) and a social inbox conversation linked to a person (0070).
--   Erasure: the person's volunteer records go, with their shifts and notes; a conversation stays, without the link or the staff notes written
--   on it. Its messages stay on the social platform.
--   Merge: both move to the survivor, who never ends up with two open records on one team or twice on one shift.
DO $$
DECLARE scope constant text := 'tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid';
BEGIN
  EXECUTE format('CREATE POLICY contact_links_inbox ON public.social_inbox_items TO %I USING (%s) WITH CHECK (%s)', current_user, scope, scope);
  EXECUTE format('CREATE POLICY contact_links_inbox_notes ON public.social_inbox_notes TO %I USING (%s) WITH CHECK (%s)', current_user, scope, scope);
END $$;--> statement-breakpoint
CREATE FUNCTION public.contact_links_before_erase() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.tenant_id', true), '');
BEGIN
  PERFORM set_config('app.tenant_id', OLD.tenant_id::text, true);
  INSERT INTO public.volunteer_roster_grants VALUES (pg_backend_pid(), pg_current_xact_id()::text, OLD.tenant_id);
  -- Shift assignments go with the record (cascade), so no shift points back.
  DELETE FROM public.volunteers WHERE tenant_id = OLD.tenant_id AND contact_id = OLD.id;
  DELETE FROM public.volunteer_roster_grants WHERE backend = pg_backend_pid();
  DELETE FROM public.social_inbox_notes n WHERE n.tenant_id = OLD.tenant_id AND EXISTS (
    SELECT 1 FROM public.social_inbox_items i WHERE i.tenant_id = n.tenant_id AND i.id = n.item_id AND i.contact_id = OLD.id);
  UPDATE public.social_inbox_items SET contact_id = NULL, version = version + 1 WHERE tenant_id = OLD.tenant_id AND contact_id = OLD.id;
  PERFORM set_config('app.tenant_id', previous, true);
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.contact_links_before_erase() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER contact_links_before_erase BEFORE UPDATE OF id ON public.contacts
  FOR EACH ROW WHEN (OLD.id IS DISTINCT FROM NEW.id AND NEW.erased_at IS NOT NULL) EXECUTE FUNCTION public.contact_links_before_erase();--> statement-breakpoint
-- Runs inside the merge, which has already checked the actor and locked both people. A definer of its own, so it works under its owner's row
-- policies whoever owns the merge; only that owner (and a role granted it) can call it, and only for the ministry the transaction is in.
CREATE FUNCTION public.contact_links_move(p_tenant uuid, p_target uuid, p_source uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE today date; record public.volunteers; kept public.volunteers; older public.volunteers; newer public.volunteers; joined text;
BEGIN
  IF p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid THEN
    RAISE EXCEPTION 'merge access denied' USING ERRCODE = '42501';
  END IF;
  -- The roster's own lock, so a change made meanwhile cannot leave a duplicate behind.
  PERFORM pg_advisory_xact_lock(hashtextextended('volunteer:' || p_tenant::text, 0));
  SELECT (now() AT TIME ZONE w.time_zone)::date INTO STRICT today FROM public.workspaces w WHERE w.tenant_id = p_tenant;
  INSERT INTO public.volunteer_roster_grants VALUES (pg_backend_pid(), pg_current_xact_id()::text, p_tenant);
  FOR record IN SELECT * FROM public.volunteers WHERE tenant_id = p_tenant AND contact_id = p_source ORDER BY start_date, id FOR UPDATE LOOP
    -- A shift the survivor is already on keeps the survivor's place.
    DELETE FROM public.volunteer_assignments a WHERE a.tenant_id = p_tenant AND a.volunteer_id = record.id AND EXISTS (
      SELECT 1 FROM public.volunteer_assignments b JOIN public.volunteers v ON v.tenant_id = b.tenant_id AND v.id = b.volunteer_id
      WHERE b.tenant_id = p_tenant AND b.slot_id = a.slot_id AND v.contact_id = p_target);
    kept := NULL;
    IF record.end_date IS NULL OR (record.end_date >= today AND record.end_date >= record.start_date) THEN
      SELECT * INTO kept FROM public.volunteers v WHERE (v.tenant_id, v.contact_id, v.role_id) = (p_tenant, p_target, record.role_id)
        AND (v.end_date IS NULL OR (v.end_date >= today AND v.end_date >= v.start_date)) ORDER BY v.end_date DESC NULLS FIRST, v.id LIMIT 1;
    END IF;
    IF kept.id IS NULL THEN
      UPDATE public.volunteers SET contact_id = p_target WHERE tenant_id = p_tenant AND id = record.id;
    ELSE
      IF record.start_date <= kept.start_date THEN older := record; newer := kept; ELSE older := kept; newer := record; END IF;
      joined := CASE WHEN coalesce(older.note, '') = '' THEN newer.note WHEN coalesce(newer.note, '') IN ('', older.note) THEN older.note
        ELSE older.note || E'\n' || newer.note END;
      IF coalesce(length(joined), 0) <= 2000 THEN
        UPDATE public.volunteer_assignments SET volunteer_id = kept.id WHERE tenant_id = p_tenant AND volunteer_id = record.id;
        -- The survivor serves from the earlier start and as long as either record did, and leads if either did.
        UPDATE public.volunteers SET start_date = older.start_date, note = joined, leader = kept.leader OR record.leader,
          end_date = CASE WHEN kept.end_date IS NULL OR record.end_date IS NULL THEN NULL ELSE greatest(kept.end_date, record.end_date) END
          WHERE tenant_id = p_tenant AND id = kept.id;
        DELETE FROM public.volunteers WHERE tenant_id = p_tenant AND id = record.id;
      ELSE
        -- Both notes do not fit in one record: the newer record serves on and the older one stays as history, ended, with its note whole.
        UPDATE public.volunteer_assignments SET volunteer_id = newer.id WHERE tenant_id = p_tenant AND volunteer_id = older.id;
        UPDATE public.volunteers SET contact_id = p_target, start_date = older.start_date, leader = older.leader OR newer.leader,
          end_date = CASE WHEN older.end_date IS NULL OR newer.end_date IS NULL THEN NULL ELSE greatest(older.end_date, newer.end_date) END
          WHERE tenant_id = p_tenant AND id = newer.id;
        UPDATE public.volunteers SET contact_id = p_target, leader = false, end_date = greatest(today - 1, older.start_date - 1)
          WHERE tenant_id = p_tenant AND id = older.id;
      END IF;
    END IF;
  END LOOP;
  DELETE FROM public.volunteer_roster_grants WHERE backend = pg_backend_pid();
  UPDATE public.social_inbox_items SET contact_id = p_target, version = version + 1 WHERE tenant_id = p_tenant AND contact_id = p_source;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.contact_links_move(uuid, uuid, uuid) FROM PUBLIC, harvest_app;--> statement-breakpoint
DO $$
DECLARE def text; updated text;
  needle constant text := 'PERFORM public.erase_contact(p_tenant, p_source);';
  added constant text := 'PERFORM public.contact_links_move(p_tenant, p_target, p_source); ';
BEGIN
  def := pg_catalog.pg_get_functiondef('public.merge_contacts_before_nl02(uuid,uuid,uuid)'::regprocedure);
  updated := pg_catalog.replace(def, needle, added || needle);
  IF pg_catalog.length(updated) - pg_catalog.length(def) <> pg_catalog.length(added) THEN
    RAISE EXCEPTION 'merge_contacts_before_nl02: expected one contact merge erasure hook';
  END IF;
  EXECUTE updated;
END $$;
--> statement-breakpoint
-- Lock order: the roster first, then people. A roster change holds the roster's lock and then needs the person (the foreign key), so a merge or
-- an erasure that locked the person first and asked for the roster lock afterwards deadlocked with it. Both now take it before any person.
DO $$
DECLARE patch record; def text; updated text;
  added constant text := 'PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(''volunteer:'' || p_tenant::text, 0));
  ';
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ('public.erase_contact(uuid,uuid)'::regprocedure, 'SELECT erased_at INTO erased_time FROM public.contacts'),
    ('public.merge_contacts_scoped(uuid,uuid,uuid)'::regprocedure, 'PERFORM 1 FROM public.contacts WHERE tenant_id = p_tenant AND id IN (p_target, p_source)')
  ) AS p(target, needle) LOOP
    def := pg_catalog.pg_get_functiondef(patch.target);
    -- The anchor is the first lock on people, after the actor check; it must occur exactly once.
    IF pg_catalog.length(def) - pg_catalog.length(pg_catalog.replace(def, patch.needle, '')) <> pg_catalog.length(patch.needle) THEN
      RAISE EXCEPTION '%: expected exactly one "%"', patch.target, patch.needle;
    END IF;
    updated := pg_catalog.replace(def, patch.needle, added || patch.needle);
    EXECUTE updated;
  END LOOP;
END $$;
