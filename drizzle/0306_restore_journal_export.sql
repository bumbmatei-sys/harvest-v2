-- U01-11, the restore record after recording (0305): rows leave the database. Two ways, both for the worker login only:
--  * the daily expiry deletes every record older than the approved 30 days, whether or not anything was exported;
--  * the export takes rows not yet exported, and deletes them once the caller has stored them safely (same transaction).
-- Nothing is scheduled or switched on by this migration.
-- One row naming the current life of the database; to be replaced by the replay step after a restore, so that reused sequence numbers never
-- name the same object.
CREATE TABLE public.restore_epoch (one boolean PRIMARY KEY DEFAULT true CHECK (one), id uuid NOT NULL DEFAULT gen_random_uuid());--> statement-breakpoint
INSERT INTO public.restore_epoch DEFAULT VALUES;--> statement-breakpoint
ALTER TABLE public.restore_epoch ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.restore_epoch FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.restore_epoch FROM PUBLIC, harvest_app;--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN REVOKE ALL ON public.restore_epoch FROM harvest_worker; END IF;
  EXECUTE format($p$CREATE POLICY restore_epoch_owner ON public.restore_epoch TO %I
    USING (current_setting('app.restore_journal', true) = 'on') WITH CHECK (current_setting('app.restore_journal', true) = 'on')$p$, current_user);
END $$;--> statement-breakpoint
CREATE FUNCTION public.restore_journal_expire() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE removed integer;
BEGIN
  IF session_user <> 'harvest_worker' THEN RAISE insufficient_privilege; END IF;
  PERFORM set_config('app.restore_journal', 'on', true);
  -- A backup from late on day D (before the act) lives until late on day D+30, so the record must outlive that day: gone by the run of D+31.
  DELETE FROM public.restore_journal WHERE day < (now() AT TIME ZONE 'UTC')::date - 30;
  GET DIAGNOSTICS removed = ROW_COUNT;
  PERFORM set_config('app.restore_journal', '', true);
  RETURN removed;
END $$;--> statement-breakpoint
-- Locks the oldest rows nobody else is exporting. The lock lasts for the caller's transaction, so a failed upload releases them unchanged.
CREATE FUNCTION public.restore_journal_claim(p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  IF session_user <> 'harvest_worker' THEN RAISE insufficient_privilege; END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 10000 THEN RAISE invalid_parameter_value; END IF;
  PERFORM set_config('app.restore_journal', 'on', true);
  SELECT jsonb_build_object('epoch', (SELECT e.id FROM public.restore_epoch e), 'rows', coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.seq), '[]'::jsonb))
    INTO result FROM (SELECT * FROM public.restore_journal j ORDER BY j.seq LIMIT p_limit FOR UPDATE SKIP LOCKED) r;
  PERFORM set_config('app.restore_journal', '', true);
  RETURN result;
END $$;--> statement-breakpoint
CREATE FUNCTION public.restore_journal_confirm(p_seqs bigint[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE removed integer;
BEGIN
  IF session_user <> 'harvest_worker' THEN RAISE insufficient_privilege; END IF;
  PERFORM set_config('app.restore_journal', 'on', true);
  DELETE FROM public.restore_journal WHERE seq = ANY(p_seqs);
  GET DIAGNOSTICS removed = ROW_COUNT;
  PERFORM set_config('app.restore_journal', '', true);
  RETURN removed;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.restore_journal_expire(), public.restore_journal_claim(integer), public.restore_journal_confirm(bigint[])
  FROM PUBLIC, harvest_app;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN RETURN; END IF;
  GRANT EXECUTE ON FUNCTION public.restore_journal_expire(), public.restore_journal_claim(integer), public.restore_journal_confirm(bigint[]) TO harvest_worker;
END $$;
