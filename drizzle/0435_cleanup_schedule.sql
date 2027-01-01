CREATE TABLE "cleanup_file_queue" (
	"tenant_id" uuid NOT NULL,
	"file_id" uuid PRIMARY KEY NOT NULL,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cleanup_task_status" (
	"task" text PRIMARY KEY NOT NULL,
	"last_run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_success_at" timestamp with time zone,
	"failed" boolean DEFAULT false NOT NULL,
	CONSTRAINT "cleanup_task_status_name" CHECK ("cleanup_task_status"."task" ~ '^[a-z0-9_:]{1,80}$')
);
--> statement-breakpoint
ALTER TABLE "cleanup_file_queue" ADD CONSTRAINT "cleanup_file_queue_file_fk" FOREIGN KEY ("tenant_id","file_id") REFERENCES "public"."files"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- The one clean-up schedule (0435). Every function here is for the worker login only; each works under the flag app.cleanup,
-- and the owner policies below let that flag see only rows already past their time. No ministry is ever removed by any of them.
ALTER TABLE public.cleanup_task_status ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.cleanup_task_status FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.cleanup_file_queue ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.cleanup_file_queue FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.cleanup_task_status, public.cleanup_file_queue FROM PUBLIC, harvest_app;--> statement-breakpoint
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY cleanup_owner ON public.cleanup_task_status TO %I USING (current_setting('app.cleanup', true) = 'on') WITH CHECK (current_setting('app.cleanup', true) = 'on')$p$, current_user);
  -- Scoped to app.cleanup = 'on'; blog_team_detach toggles it transaction-locally around its single queue insert.
  EXECUTE format($p$CREATE POLICY cleanup_owner ON public.cleanup_file_queue TO %I USING (current_setting('app.cleanup', true) = 'on') WITH CHECK (current_setting('app.cleanup', true) = 'on')$p$, current_user);
  EXECUTE format($p$CREATE POLICY cleanup_old ON public.files TO %I USING (current_setting('app.cleanup', true) = 'on' AND ((status = 'pending' AND NOT social_upload AND created_at < now() - interval '1 day') OR status = 'quarantined'%s))$p$, current_user,
    CASE WHEN EXISTS (SELECT FROM pg_attribute WHERE attrelid = 'public.files'::regclass AND attname = 'deleted_at' AND NOT attisdropped)
      THEN ' OR (status = ''deleted'' AND deleted_at < now() - interval ''30 days'')' ELSE '' END);
  EXECUTE format($p$CREATE POLICY cleanup_old ON public.bio_messages TO %I USING (current_setting('app.cleanup', true) = 'on' AND expires_at <= now())$p$, current_user);
  EXECUTE format($p$CREATE POLICY cleanup_old ON public.newsletter_signup_challenges TO %I USING (current_setting('app.cleanup', true) = 'on' AND expires_at <= now())$p$, current_user);
  EXECUTE format($p$CREATE POLICY cleanup_old ON public.newsletter_form_signups TO %I USING (current_setting('app.cleanup', true) = 'on' AND state = 'pending' AND created_at < now() - interval '30 days')$p$, current_user);
  EXECUTE format($p$CREATE POLICY cleanup_old ON public.newsletter_callback_receipts TO %I USING (current_setting('app.cleanup', true) = 'on' AND expires_at <= now())$p$, current_user);
  EXECUTE format($p$CREATE POLICY cleanup_old ON public.external_webhook_events TO %I USING (current_setting('app.cleanup', true) = 'on' AND created_at < now() - interval '30 days')$p$, current_user);
  EXECUTE format($p$CREATE POLICY cleanup_read ON public.crm_imports FOR SELECT TO %I USING (current_setting('app.cleanup', true) = 'on' AND created_at < now() - interval '90 days')$p$, current_user);
  EXECUTE format($p$CREATE POLICY cleanup_old ON public.crm_import_rows TO %I USING (current_setting('app.cleanup', true) = 'on')$p$, current_user);
END $$;--> statement-breakpoint
-- A raw callback is append-only, except that the clean-up may empty its content after 30 days. The hash and the ids stay, so a repeat is still known.
CREATE OR REPLACE FUNCTION public.reject_webhook_audit_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND current_setting('app.cleanup', true) = 'on'
    AND current_user = pg_get_userbyid((SELECT proowner FROM pg_proc WHERE oid = 'public.erase_contact(uuid,uuid)'::regprocedure))
    AND NEW.raw_body = '' AND NEW.payload = '{}'::jsonb
    AND to_jsonb(NEW) - 'raw_body' - 'payload' = to_jsonb(OLD) - 'raw_body' - 'payload' THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'external_webhook_events are append-only';
END $$;--> statement-breakpoint
-- An update is now judged row by row, so the clean-up's one change can pass. Deleting and truncating stay refused outright.
DROP TRIGGER webhook_audit_append_only ON public.external_webhook_events;--> statement-breakpoint
CREATE TRIGGER webhook_audit_append_only BEFORE DELETE OR TRUNCATE ON public.external_webhook_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.reject_webhook_audit_mutation();--> statement-breakpoint
CREATE TRIGGER webhook_audit_content_only BEFORE UPDATE ON public.external_webhook_events
  FOR EACH ROW EXECUTE FUNCTION public.reject_webhook_audit_mutation();--> statement-breakpoint
CREATE FUNCTION public.cleanup_enter(p_limit integer) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM public.blog_scope_clear(); PERFORM public.account_self_reset(); PERFORM public.community_definer_reset();
  IF session_user <> 'harvest_worker' THEN RAISE insufficient_privilege; END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 1000 THEN RAISE invalid_parameter_value; END IF;
  PERFORM set_config('app.cleanup', 'on', true);
END $$;--> statement-breakpoint
-- "Message me" requests past their 90 days.
CREATE FUNCTION public.cleanup_bio_messages(p_limit integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE removed integer;
BEGIN
  PERFORM public.cleanup_enter(p_limit);
  WITH due AS (SELECT tenant_id, id FROM public.bio_messages WHERE expires_at <= now() ORDER BY expires_at LIMIT p_limit FOR UPDATE SKIP LOCKED)
  DELETE FROM public.bio_messages m USING due WHERE m.tenant_id = due.tenant_id AND m.id = due.id;
  GET DIAGNOSTICS removed = ROW_COUNT;
  PERFORM set_config('app.cleanup', '', true);
  RETURN removed;
END $$;--> statement-breakpoint
-- Newsletter sign-ups nobody confirmed: 30 days at most. An expired confirmation link goes too.
CREATE FUNCTION public.cleanup_unconfirmed_signups(p_limit integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE removed integer; more integer;
BEGIN
  PERFORM public.cleanup_enter(p_limit);
  WITH due AS (SELECT token_hash FROM public.newsletter_signup_challenges WHERE expires_at <= now() LIMIT p_limit FOR UPDATE SKIP LOCKED)
  DELETE FROM public.newsletter_signup_challenges c USING due WHERE c.token_hash = due.token_hash;
  GET DIAGNOSTICS removed = ROW_COUNT;
  WITH due AS (SELECT tenant_id, id FROM public.newsletter_form_signups WHERE state = 'pending' AND created_at < now() - interval '30 days' LIMIT p_limit FOR UPDATE SKIP LOCKED)
  DELETE FROM public.newsletter_form_signups s USING due WHERE s.tenant_id = due.tenant_id AND s.id = due.id;
  GET DIAGNOSTICS more = ROW_COUNT;
  PERFORM set_config('app.cleanup', '', true);
  RETURN removed + more;
END $$;--> statement-breakpoint
-- The pasted-in cells of an import after 90 days. What was imported, and what it created, stays.
CREATE FUNCTION public.cleanup_import_rows(p_limit integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE cleared integer;
BEGIN
  PERFORM public.cleanup_enter(p_limit);
  WITH due AS (SELECT r.tenant_id, r.import_id, r.row_number FROM public.crm_import_rows r JOIN public.crm_imports i ON i.tenant_id = r.tenant_id AND i.id = r.import_id
      WHERE i.created_at < now() - interval '90 days' AND (r.raw <> '[]'::jsonb OR r.match_keys <> '{}'::text[]) LIMIT p_limit FOR UPDATE OF r SKIP LOCKED)
  UPDATE public.crm_import_rows r SET raw = '[]'::jsonb, match_keys = '{}'::text[] FROM due
    WHERE r.tenant_id = due.tenant_id AND r.import_id = due.import_id AND r.row_number = due.row_number;
  GET DIAGNOSTICS cleared = ROW_COUNT;
  PERFORM set_config('app.cleanup', '', true);
  RETURN cleared;
END $$;--> statement-breakpoint
-- What a provider sent us, word for word: 30 days.
CREATE FUNCTION public.cleanup_callbacks(p_limit integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE cleared integer; more integer;
BEGIN
  PERFORM public.cleanup_enter(p_limit);
  WITH due AS (SELECT tenant_id, id FROM public.external_webhook_events WHERE created_at < now() - interval '30 days' AND raw_body <> '' ORDER BY created_at LIMIT p_limit FOR UPDATE SKIP LOCKED)
  UPDATE public.external_webhook_events e SET raw_body = '', payload = '{}'::jsonb FROM due WHERE e.tenant_id = due.tenant_id AND e.id = due.id;
  GET DIAGNOSTICS cleared = ROW_COUNT;
  WITH due AS (SELECT message_id FROM public.newsletter_callback_receipts WHERE expires_at <= now() LIMIT p_limit FOR UPDATE SKIP LOCKED)
  DELETE FROM public.newsletter_callback_receipts r USING due WHERE r.message_id = due.message_id;
  GET DIAGNOSTICS more = ROW_COUNT;
  PERFORM set_config('app.cleanup', '', true);
  RETURN cleared + more;
END $$;--> statement-breakpoint
-- Sign-in code and rate counters older than a day.
CREATE FUNCTION public.cleanup_sign_in_counters(p_limit integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE removed integer; more integer;
BEGIN
  PERFORM public.cleanup_enter(p_limit);
  WITH due AS (SELECT email FROM public.otp_cooldowns o WHERE o.sent_at < now() - interval '1 day'
      AND NOT EXISTS (SELECT FROM unnest(o.issued_at) t WHERE t > now() - interval '1 day') LIMIT p_limit FOR UPDATE SKIP LOCKED)
  DELETE FROM public.otp_cooldowns o USING due WHERE o.email = due.email;
  GET DIAGNOSTICS removed = ROW_COUNT;
  WITH due AS (SELECT id FROM public.rate_limits WHERE last_request < (extract(epoch FROM now() - interval '1 day') * 1000)::bigint LIMIT p_limit FOR UPDATE SKIP LOCKED)
  DELETE FROM public.rate_limits r USING due WHERE r.id = due.id;
  GET DIAGNOSTICS more = ROW_COUNT;
  PERFORM set_config('app.cleanup', '', true);
  RETURN removed + more;
END $$;--> statement-breakpoint
-- One stored object to erase, its row locked until the caller has removed the object: an upload never finished (a day), a team photo's copy
-- that was taken back, or a file deleted 30 days ago (once deleted files exist).
CREATE FUNCTION public.cleanup_file_take(p_skip uuid[]) RETURNS TABLE (file_id uuid, tenant_id uuid, object_key text, multipart_id text, reason text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE
  v_file_id uuid;
  v_tenant_id uuid;
  v_object_key text;
  v_multipart_id text;
  v_reason text;
BEGIN
  PERFORM public.cleanup_enter(1);
  SELECT f.id, f.tenant_id, f.key, f.multipart_id, 'unfinished'::text
    INTO v_file_id, v_tenant_id, v_object_key, v_multipart_id, v_reason
    FROM public.files f
    WHERE f.status = 'pending' AND NOT f.social_upload AND f.created_at < now() - interval '1 day' AND NOT (f.id = ANY (coalesce(p_skip, '{}')))
    ORDER BY f.created_at LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF v_file_id IS NULL THEN
    SELECT f.id, f.tenant_id, f.key, f.multipart_id, 'team_photo'::text
      INTO v_file_id, v_tenant_id, v_object_key, v_multipart_id, v_reason
      FROM public.cleanup_file_queue q JOIN public.files f ON f.tenant_id = q.tenant_id AND f.id = q.file_id
      WHERE f.status = 'quarantined' AND NOT (f.id = ANY (coalesce(p_skip, '{}'))) ORDER BY q.queued_at LIMIT 1 FOR UPDATE OF f SKIP LOCKED;
  END IF;
  IF v_file_id IS NULL AND EXISTS (SELECT FROM pg_attribute WHERE attrelid = 'public.files'::regclass AND attname = 'deleted_at' AND NOT attisdropped) THEN
    EXECUTE $q$SELECT f.id, f.tenant_id, f.key, f.multipart_id, 'deleted'::text FROM public.files f
      WHERE f.status = 'deleted' AND f.deleted_at < now() - interval '30 days' AND f.erased_at IS NULL AND NOT (f.id = ANY (coalesce($1, '{}')))
      ORDER BY f.deleted_at LIMIT 1 FOR UPDATE SKIP LOCKED$q$
      INTO v_file_id, v_tenant_id, v_object_key, v_multipart_id, v_reason
      USING p_skip;
  END IF;
  PERFORM set_config('app.cleanup', '', true);
  IF v_file_id IS NOT NULL THEN
    RETURN QUERY SELECT v_file_id, v_tenant_id, v_object_key, v_multipart_id, v_reason;
  END IF;
END $$;--> statement-breakpoint
CREATE FUNCTION public.cleanup_file_done(p_file uuid, p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM public.cleanup_enter(1);
  IF p_reason = 'deleted' THEN
    EXECUTE 'UPDATE public.files SET erased_at = now() WHERE id = $1 AND status = ''deleted'' AND deleted_at < now() - interval ''30 days''' USING p_file;
  ELSIF p_reason = 'unfinished' THEN
    BEGIN
      DELETE FROM public.files WHERE id = p_file AND status = 'pending' AND NOT social_upload AND created_at < now() - interval '1 day';
    -- Something still points at the row: it stays (served nowhere), its object is gone.
    EXCEPTION WHEN foreign_key_violation THEN NULL; END;
    DELETE FROM public.cleanup_file_queue WHERE file_id = p_file;
  ELSIF p_reason = 'team_photo' THEN
    BEGIN
      DELETE FROM public.files WHERE id = p_file AND status = 'quarantined';
    -- Something still points at the row: it stays (served nowhere), its object is gone.
    EXCEPTION WHEN foreign_key_violation THEN NULL; END;
    DELETE FROM public.cleanup_file_queue WHERE file_id = p_file;
  ELSE
    PERFORM set_config('app.cleanup', '', true);
    RAISE invalid_parameter_value;
  END IF;
  PERFORM set_config('app.cleanup', '', true);
END $$;--> statement-breakpoint
-- Every way a team photo is taken back goes through blog_team_detach: it now also notes the copy, so its stored object is erased.
DO $$ DECLARE def text; anchor constant text := 'DELETE FROM public.blog_album_photos WHERE tenant_id = p_tenant AND file_id = p_file;'; BEGIN
  def := pg_get_functiondef('public.blog_team_detach(uuid,uuid)'::regprocedure);
  IF length(def) - length(replace(def, anchor, '')) <> length(anchor) THEN RAISE EXCEPTION 'clean-up: unexpected body of blog_team_detach'; END IF;
  EXECUTE replace(def, anchor, anchor || $s$ PERFORM set_config('app.cleanup', 'on', true); INSERT INTO public.cleanup_file_queue (tenant_id, file_id) SELECT p_tenant, p_file WHERE EXISTS (SELECT FROM public.files WHERE tenant_id = p_tenant AND id = p_file) ON CONFLICT DO NOTHING; PERFORM set_config('app.cleanup', '', true);$s$);
END $$;--> statement-breakpoint
CREATE FUNCTION public.cleanup_record(p_task text, p_ok boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM public.cleanup_enter(1);
  INSERT INTO public.cleanup_task_status (task, last_run_at, last_success_at, failed) VALUES (p_task, now(), CASE WHEN p_ok THEN now() END, NOT p_ok)
  ON CONFLICT (task) DO UPDATE SET last_run_at = now(), last_success_at = CASE WHEN p_ok THEN now() ELSE public.cleanup_task_status.last_success_at END, failed = NOT p_ok;
  PERFORM set_config('app.cleanup', '', true);
END $$;--> statement-breakpoint
-- What needs a person: a task whose last run failed or that has not succeeded for two days, and provider release notes still waiting after two days.
CREATE FUNCTION public.cleanup_health(p_tasks text[]) RETURNS TABLE (task text, reason text) LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE office text := current_setting('app.office_release', true); social text := current_setting('app.social_release', true);
BEGIN
  PERFORM public.cleanup_enter(1);
  RETURN QUERY SELECT n.name, CASE WHEN s.failed THEN 'failed' ELSE 'not_run' END FROM unnest(p_tasks) AS n(name)
    LEFT JOIN public.cleanup_task_status s ON s.task = n.name
    WHERE s.failed OR s.last_success_at IS NULL OR s.last_success_at < now() - interval '2 days';
  PERFORM set_config('app.office_release', 'on', true); PERFORM set_config('app.social_release', 'on', true);
  RETURN QUERY SELECT 'office_releases'::text, 'waiting'::text WHERE EXISTS (SELECT FROM public.office_releases WHERE created_at < now() - interval '2 days');
  RETURN QUERY SELECT 'social_releases'::text, 'waiting'::text WHERE EXISTS (SELECT FROM public.social_releases WHERE created_at < now() - interval '2 days');
  PERFORM set_config('app.office_release', coalesce(office, ''), true); PERFORM set_config('app.social_release', coalesce(social, ''), true);
  PERFORM set_config('app.cleanup', '', true);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.cleanup_enter(integer), public.cleanup_bio_messages(integer), public.cleanup_unconfirmed_signups(integer), public.cleanup_import_rows(integer),
  public.cleanup_callbacks(integer), public.cleanup_sign_in_counters(integer), public.cleanup_file_take(uuid[]), public.cleanup_file_done(uuid, text),
  public.cleanup_record(text, boolean), public.cleanup_health(text[]) FROM PUBLIC, harvest_app;--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'harvest_worker') THEN
    GRANT EXECUTE ON FUNCTION public.cleanup_bio_messages(integer), public.cleanup_unconfirmed_signups(integer), public.cleanup_import_rows(integer),
      public.cleanup_callbacks(integer), public.cleanup_sign_in_counters(integer), public.cleanup_file_take(uuid[]), public.cleanup_file_done(uuid, text),
      public.cleanup_record(text, boolean), public.cleanup_health(text[]),
      -- The release notes of accounts that are gone are retried by the schedule, not only inside someone's request.
      public.office_release_claim(integer), public.office_account_in_use(text, text), public.office_release_done(uuid),
      -- One-time form keys (0411_request_repeats.sql already defines request_repeats_clearing owner policy; grant execute to worker too).
      public.request_repeats_clear() TO harvest_worker;
  END IF;
END $$;--> statement-breakpoint
-- The new flag is blanked by every scope reset, like every other flag an owner-role policy reads.
DO $$ DECLARE fn text; def text; anchor constant text := quote_literal('app.retention_jobs') || ','; BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, anchor, '')) <> length(anchor) THEN RAISE EXCEPTION 'clean-up: unexpected body of %', fn; END IF;
    EXECUTE replace(def, anchor, anchor || quote_literal('app.cleanup') || ',');
  END LOOP;
END $$;
