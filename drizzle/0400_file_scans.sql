CREATE TABLE "file_scans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"table_name" text NOT NULL,
	"file_id" uuid NOT NULL,
	"object_key" text NOT NULL,
	"checksum" text NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"size" bigint NOT NULL,
	"uploader_id" text,
	"state" text DEFAULT 'waiting' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_try" timestamp with time zone DEFAULT now() NOT NULL,
	"receipts" text[] DEFAULT '{}'::text[] NOT NULL,
	"object_deleted_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "file_scans_object" UNIQUE("object_key","checksum"),
	CONSTRAINT "file_scan_state" CHECK ("file_scans"."state" in ('waiting', 'clean', 'infected', 'expired'))
);
--> statement-breakpoint
ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_system_actor";--> statement-breakpoint
ALTER TABLE "file_scans" ADD CONSTRAINT "file_scans_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_scans" ADD CONSTRAINT "file_scans_uploader_id_users_id_fk" FOREIGN KEY ("uploader_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "file_scans_due" ON "file_scans" USING btree ("state","next_try");--> statement-breakpoint
CREATE INDEX "file_scans_uploader" ON "file_scans" USING btree ("uploader_id","created_at");--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_system_actor" CHECK ("audit_logs"."actor_id" is not null or "audit_logs"."action" in ('followup.case.withdraw', 'followup.case.revoke', 'community.live.auto_close', 'community.moderation_report_expire', 'newsletter.signup.confirmed', 'newsletter.unsubscribe.list', 'newsletter.unsubscribe.all', 'newsletter.withdrawal.propagated', 'community.profile_save', 'community.profile_withdraw', 'community.profile_erase', 'crm.form.submit', 'bio.message.submit', 'docs.trash.purge', 'blog.external.outcome', 'privacy.contact_decrypt', 'file.scan.blocked'));--> statement-breakpoint
-- U01-13: the virus check. Neither role has a table grant; the functions below are the only way in, and file_scan_answer is the only thing that
-- makes a held file ready.
REVOKE ALL ON public.file_scans FROM PUBLIC;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_app') THEN REVOKE ALL ON public.file_scans FROM harvest_app; END IF;
  ALTER TABLE public.file_scans ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.file_scans FORCE ROW LEVEL SECURITY;
  EXECUTE format('CREATE POLICY file_scans_owner ON public.file_scans TO %I USING (current_setting(''app.file_scan'', true) = ''on'') WITH CHECK (current_setting(''app.file_scan'', true) = ''on'')', current_user);
  EXECUTE format('CREATE POLICY file_scan_audit ON public.audit_logs FOR INSERT TO %I WITH CHECK (current_setting(''app.file_scan'', true) = ''on'' AND action = ''file.scan.blocked'' AND actor_id IS NULL)', current_user);
END $$;--> statement-breakpoint
DO $$
DECLARE held text;
BEGIN
  FOREACH held IN ARRAY ARRAY['files','community_files','community_picture_files','campaign_files','event_files','bio_files','fundraising_files','reading_plan_cover_files'] LOOP
    EXECUTE format('CREATE POLICY file_scan_read ON public.%I FOR SELECT TO %I USING (current_setting(''app.file_scan'', true) = ''on'')', held, current_user);
    EXECUTE format('CREATE POLICY file_scan_decide ON public.%I FOR UPDATE TO %I USING (current_setting(''app.file_scan'', true) = ''on'') WITH CHECK (current_setting(''app.file_scan'', true) = ''on'')', held, current_user);
  END LOOP;
END $$;--> statement-breakpoint
-- Every table that holds uploaded objects, as one list.
CREATE FUNCTION public.file_scan_objects(p_key text) RETURNS TABLE (table_name text, file_id uuid, tenant_id uuid, checksum text, name text, mime text, size bigint, status text, uploader text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT 'files', id, tenant_id, checksum, name, mime, size::bigint, status, owner_id FROM public.files WHERE key = p_key
  UNION ALL SELECT 'community_files', id, tenant_id, checksum, name, mime, size::bigint, status, uploader_id FROM public.community_files WHERE key = p_key
  UNION ALL SELECT 'community_picture_files', id, tenant_id, checksum, name, mime, size::bigint, status, uploader_id FROM public.community_picture_files WHERE key = p_key
  UNION ALL SELECT 'campaign_files', id, tenant_id, checksum, name, mime, size::bigint, status, uploader_id FROM public.campaign_files WHERE key = p_key
  UNION ALL SELECT 'event_files', id, tenant_id, checksum, name, mime, size::bigint, status, uploader_id FROM public.event_files WHERE key = p_key
  UNION ALL SELECT 'bio_files', id, tenant_id, checksum, name, mime, size::bigint, status, uploader_id FROM public.bio_files WHERE key = p_key
  UNION ALL SELECT 'fundraising_files', id, tenant_id, checksum, name, mime, size::bigint, status, uploader_id FROM public.fundraising_files WHERE key = p_key
  UNION ALL SELECT 'reading_plan_cover_files', id, tenant_id, checksum, name, mime, size::bigint, status, uploader_id FROM public.reading_plan_cover_files WHERE key = p_key
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.file_scan_objects(text) FROM PUBLIC;--> statement-breakpoint
-- Asked by the uploader for their own stored, still unreleased object. Asking again changes nothing.
CREATE FUNCTION public.file_scan_open(p_key text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.file_scan', true), '');
  me text := nullif(current_setting('app.user_id', true), '');
  found boolean;
BEGIN
  PERFORM set_config('app.file_scan', 'on', true);
  INSERT INTO public.file_scans (tenant_id, table_name, file_id, object_key, checksum, name, mime, size, uploader_id)
    SELECT o.tenant_id, o.table_name, o.file_id, p_key, o.checksum, o.name, o.mime, o.size, o.uploader
    FROM public.file_scan_objects(p_key) o WHERE o.status = 'uploaded' AND o.uploader = me
    ON CONFLICT (object_key, checksum) DO NOTHING;
  found := EXISTS (SELECT FROM public.file_scans s WHERE s.object_key = p_key AND s.uploader_id = me);
  PERFORM set_config('app.file_scan', previous, true);
  RETURN found;
END $$;--> statement-breakpoint
-- Release or block the one object a scan row names. 'ready' only from 'uploaded'; a block reaches a released file too.
CREATE FUNCTION public.file_scan_move(p_table text, p_id uuid, p_key text, p_checksum text, p_ready boolean, p_from text DEFAULT 'uploaded') RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- A retired file is served nowhere and some guards refuse any change to it: the check still ends, and an infected object still goes.
  EXECUTE format('UPDATE public.%I AS held SET status = %L WHERE id = $1 AND key = $2 AND checksum = $3 AND status = ANY($4)
    AND (to_jsonb(held) ->> ''retired_at'') IS NULL AND (to_jsonb(held) ->> ''social_retired_at'') IS NULL', p_table, CASE WHEN p_ready THEN 'ready' ELSE 'quarantined' END)
    USING p_id, p_key, p_checksum, CASE WHEN p_ready THEN ARRAY[p_from] ELSE ARRAY['uploaded', 'ready', 'sample'] END;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.file_scan_move(text, uuid, text, text, boolean, text) FROM PUBLIC;--> statement-breakpoint
-- The scanner's answer, already verified by the server. Safe to repeat; an answer for another object matches nothing; infected beats everything.
CREATE FUNCTION public.file_scan_answer(p_key text, p_checksum text, p_verdict text, p_receipt text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.file_scan', true), '');
  scan public.file_scans;
  outcome text;
BEGIN
  IF p_verdict NOT IN ('clean', 'infected') OR length(coalesce(p_receipt, '')) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'file scan answer is not valid' USING ERRCODE = '22023'; END IF;
  PERFORM set_config('app.file_scan', 'on', true);
  SELECT * INTO scan FROM public.file_scans WHERE object_key = p_key AND checksum = p_checksum FOR UPDATE;
  IF NOT FOUND THEN outcome := 'unknown';
  ELSIF p_receipt = ANY (scan.receipts) THEN outcome := 'repeat';
  ELSE
    UPDATE public.file_scans SET receipts = (array_append(receipts, p_receipt))[greatest(1, cardinality(receipts) - 8):] WHERE id = scan.id;
    -- Never answered in time: a clean answer still releases it while its object is kept (30 days), so a scanner that was down costs nobody a file.
    IF p_verdict = 'clean' AND (scan.state = 'waiting' OR (scan.state = 'expired' AND scan.object_deleted_at IS NULL AND scan.decided_at > now() - interval '30 days')) THEN
      PERFORM public.file_scan_move(scan.table_name, scan.file_id, p_key, p_checksum, true, CASE WHEN scan.state = 'expired' THEN 'quarantined' ELSE 'uploaded' END);
      UPDATE public.file_scans SET state = 'clean', decided_at = now() WHERE id = scan.id;
      outcome := 'clean';
    ELSIF p_verdict = 'infected' AND scan.state <> 'infected' THEN
      PERFORM public.file_scan_move(scan.table_name, scan.file_id, p_key, p_checksum, false);
      UPDATE public.file_scans SET state = 'infected', decided_at = now(), read_at = NULL WHERE id = scan.id;
      INSERT INTO public.audit_logs (tenant_id, action, target_id) VALUES (scan.tenant_id, 'file.scan.blocked', scan.file_id::text);
      outcome := 'blocked';
    ELSE outcome := 'ignored';
    END IF;
  END IF;
  PERFORM set_config('app.file_scan', previous, true);
  RETURN outcome;
END $$;--> statement-breakpoint
-- What the worker asks again: at once, then after 1 minute, 5 minutes, 30 minutes, 2 hours, then daily.
CREATE FUNCTION public.file_scan_due(p_limit integer) RETURNS TABLE (object_key text, checksum text, mime text, size bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.file_scan', true), '');
BEGIN
  PERFORM set_config('app.file_scan', 'on', true);
  RETURN QUERY WITH due AS (
      SELECT s.id FROM public.file_scans s WHERE (s.state = 'waiting' OR (s.state = 'expired' AND s.object_deleted_at IS NULL AND s.decided_at > now() - interval '30 days')) AND s.next_try <= now() ORDER BY s.next_try LIMIT least(greatest(p_limit, 0), 100) FOR UPDATE SKIP LOCKED
    ) UPDATE public.file_scans s SET attempts = s.attempts + 1,
        next_try = now() + (ARRAY[interval '1 minute', interval '5 minutes', interval '30 minutes', interval '2 hours', interval '1 day'])[least(s.attempts + 1, 5)]
      FROM due WHERE s.id = due.id RETURNING s.object_key, s.checksum, s.mime, s.size;
  PERFORM set_config('app.file_scan', previous, true);
END $$;--> statement-breakpoint
-- Seven days without an answer: blocked, and the uploader is told.
CREATE FUNCTION public.file_scan_expire(p_limit integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.file_scan', true), '');
  scan public.file_scans;
  done integer := 0;
BEGIN
  PERFORM set_config('app.file_scan', 'on', true);
  FOR scan IN SELECT * FROM public.file_scans WHERE state = 'waiting' AND created_at <= now() - interval '7 days' ORDER BY created_at LIMIT least(greatest(p_limit, 0), 100) FOR UPDATE SKIP LOCKED LOOP
    -- One row that cannot be moved waits for the next pass; it never stops the others.
    BEGIN
      PERFORM public.file_scan_move(scan.table_name, scan.file_id, scan.object_key, scan.checksum, false);
      UPDATE public.file_scans SET state = 'expired', decided_at = now() WHERE id = scan.id;
      INSERT INTO public.audit_logs (tenant_id, action, target_id) VALUES (scan.tenant_id, 'file.scan.blocked', scan.file_id::text);
      done := done + 1;
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'file scan % could not expire: %', scan.id, SQLSTATE;
    END;
  END LOOP;
  PERFORM set_config('app.file_scan', previous, true);
  RETURN done;
END $$;--> statement-breakpoint
-- Objects to remove from storage: infected at once, never answered 30 days after it was blocked. No other object can be named.
CREATE FUNCTION public.file_scan_to_delete(p_key text, p_limit integer) RETURNS SETOF text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.file_scan', true), '');
BEGIN
  PERFORM set_config('app.file_scan', 'on', true);
  RETURN QUERY SELECT s.object_key FROM public.file_scans s WHERE (s.state = 'infected' OR (s.state = 'expired' AND s.decided_at <= now() - interval '30 days')) AND s.object_deleted_at IS NULL AND (p_key IS NULL OR s.object_key = p_key)
    ORDER BY s.decided_at LIMIT least(greatest(p_limit, 0), 100);
  PERFORM set_config('app.file_scan', previous, true);
END $$;--> statement-breakpoint
CREATE FUNCTION public.file_scan_deleted(p_key text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.file_scan', true), '');
BEGIN
  PERFORM set_config('app.file_scan', 'on', true);
  UPDATE public.file_scans SET object_deleted_at = now() WHERE object_key = p_key AND (state = 'infected' OR (state = 'expired' AND decided_at <= now() - interval '30 days')) AND object_deleted_at IS NULL;
  PERFORM set_config('app.file_scan', previous, true);
END $$;--> statement-breakpoint
-- The uploader's own blocked files in one ministry, for the bell; the mark as read is theirs alone.
CREATE FUNCTION public.file_scan_notices() RETURNS TABLE (id uuid, tenant_id uuid, table_name text, name text, state text, decided_at timestamptz, read_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.file_scan', true), '');
BEGIN
  PERFORM set_config('app.file_scan', 'on', true);
  RETURN QUERY SELECT s.id, s.tenant_id, s.table_name, s.name, s.state, s.decided_at, s.read_at FROM public.file_scans s
    WHERE s.uploader_id = nullif(current_setting('app.user_id', true), '') AND s.state IN ('infected', 'expired')
    ORDER BY s.decided_at DESC LIMIT 20;
  PERFORM set_config('app.file_scan', previous, true);
END $$;--> statement-breakpoint
CREATE FUNCTION public.file_scan_read(p_ids uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.file_scan', true), '');
BEGIN
  PERFORM set_config('app.file_scan', 'on', true);
  UPDATE public.file_scans SET read_at = now() WHERE read_at IS NULL AND uploader_id = nullif(current_setting('app.user_id', true), '') AND (p_ids IS NULL OR id = ANY (p_ids));
  PERFORM set_config('app.file_scan', previous, true);
END $$;--> statement-breakpoint
DO $$
DECLARE signature text;
BEGIN
  FOREACH signature IN ARRAY ARRAY['file_scan_open(text)','file_scan_answer(text,text,text,text)','file_scan_due(integer)','file_scan_expire(integer)',
    'file_scan_to_delete(text,integer)','file_scan_deleted(text)','file_scan_notices()','file_scan_read(uuid[])'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC', signature);
  END LOOP;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_app') THEN
    GRANT EXECUTE ON FUNCTION public.file_scan_open(text), public.file_scan_answer(text,text,text,text), public.file_scan_to_delete(text,integer),
      public.file_scan_deleted(text), public.file_scan_notices(), public.file_scan_read(uuid[]) TO harvest_app;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN
    GRANT EXECUTE ON FUNCTION public.file_scan_due(integer), public.file_scan_expire(integer), public.file_scan_answer(text,text,text,text),
      public.file_scan_to_delete(text,integer), public.file_scan_deleted(text) TO harvest_worker;
  END IF;
END $$;
--> statement-breakpoint
-- The new flag is cleared by every scope reset, like the other definer flags.
DO $$ DECLARE fn text; def text; anchor constant text := quote_literal('app.access_target') || ',';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, anchor, '')) <> length(anchor) OR position('app.file_scan' IN def) > 0 THEN
      RAISE EXCEPTION 'file scans: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, anchor, anchor || quote_literal('app.file_scan') || ',');
  END LOOP;
END $$;
--> statement-breakpoint
-- The guards on project and giving-page covers let the uploader alone change a state. The check's own two moves, made with the owner's rights, pass too.
DO $$ DECLARE fn text; def text; anchor constant text := 'NEW.status IS DISTINCT FROM OLD.status AND NOT (';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.campaign_files_guard_update()', 'public.fundraising_files_guard_update()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, anchor, '')) <> length(anchor) THEN RAISE EXCEPTION 'file scans: unexpected body of %', fn; END IF;
    EXECUTE replace(def, anchor, 'NEW.status IS DISTINCT FROM OLD.status AND NOT (coalesce(current_setting(''app.file_scan'', true), '''') = ''on'' AND current_user <> ''harvest_app''
      AND ((OLD.status IN (''uploaded'', ''quarantined'') AND NEW.status = ''ready'') OR (OLD.status IN (''uploaded'', ''ready'') AND NEW.status = ''quarantined''))) AND NOT (');
  END LOOP;
END $$;
