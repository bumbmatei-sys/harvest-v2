CREATE TABLE "help_issue_votes" (
	"issue_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "help_issue_votes_issue_id_user_id_pk" PRIMARY KEY("issue_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "help_issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"state" text DEFAULT 'received' NOT NULL,
	"published_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "help_issues_shape" CHECK (length("help_issues"."title") between 1 and 200 and length("help_issues"."body") <= 2000 and "help_issues"."state" in ('received','working','fixed'))
);
--> statement-breakpoint
CREATE TABLE "help_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"from_staff" boolean DEFAULT false NOT NULL,
	"author_id" text,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "help_messages_body" CHECK (length("help_messages"."body") <= 4000)
);
--> statement-breakpoint
CREATE TABLE "help_news" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"picture" text,
	"published_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "help_news_shape" CHECK (length("help_news"."title") between 1 and 200 and length("help_news"."body") <= 2000 and ("help_news"."picture" is null or "help_news"."picture" ~ '^[A-Za-z]{1,40}$'))
);
--> statement-breakpoint
CREATE TABLE "help_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"report_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "help_notices_kind" CHECK ("help_notices"."kind" in ('answer','state'))
);
--> statement-breakpoint
CREATE TABLE "help_pictures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"bytes" "bytea",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "help_pictures_size" CHECK ("help_pictures"."bytes" is null or octet_length("help_pictures"."bytes") between 1 and 614400)
);
--> statement-breakpoint
CREATE TABLE "help_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"client_key" uuid NOT NULL,
	"kind" text NOT NULL,
	"state" text DEFAULT 'received' NOT NULL,
	"body" text NOT NULL,
	"weight" text,
	"topic" text,
	"details" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "help_reports_once" UNIQUE("user_id","client_key"),
	CONSTRAINT "help_reports_shape" CHECK ("help_reports"."kind" in ('problem','idea') and "help_reports"."state" in ('received','working','fixed') and length("help_reports"."body") between 1 and 4000 and ("help_reports"."weight" is null or "help_reports"."weight" in ('little','going','stuck'))
    and ("help_reports"."topic" is null or "help_reports"."topic" in ('people','services','events','giving','newsletter','community','other')) and ("help_reports"."details" is null or pg_column_size("help_reports"."details") <= 2000))
);
--> statement-breakpoint
ALTER TABLE "help_issue_votes" ADD CONSTRAINT "help_issue_votes_issue_id_help_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."help_issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_issue_votes" ADD CONSTRAINT "help_issue_votes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_messages" ADD CONSTRAINT "help_messages_report_id_help_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."help_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_messages" ADD CONSTRAINT "help_messages_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_notices" ADD CONSTRAINT "help_notices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_notices" ADD CONSTRAINT "help_notices_report_id_help_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."help_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_pictures" ADD CONSTRAINT "help_pictures_report_id_help_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."help_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_reports" ADD CONSTRAINT "help_reports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "help_messages_report_idx" ON "help_messages" USING btree ("report_id","created_at");--> statement-breakpoint
CREATE INDEX "help_notices_user_idx" ON "help_notices" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "help_pictures_report_idx" ON "help_pictures" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "help_reports_state_idx" ON "help_reports" USING btree ("state","last_message_at");--> statement-breakpoint
-- Help (drawings approved 25 December). A report belongs to the person who sent it: no ministry reads it, only Harvest staff, and staff only through the
-- functions below, which check the role and write the staff audit. The app role reads and writes a person's own rows and nothing else.
DO $$
DECLARE rel text;
BEGIN
  FOREACH rel IN ARRAY ARRAY['help_reports','help_messages','help_pictures','help_notices','help_issues','help_issue_votes','help_news'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', rel);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', rel);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, harvest_app', rel);
    -- Open only inside the functions here, which set the flag after their own check; harvest_app never matches.
    EXECUTE format($p$CREATE POLICY help_definer ON public.%I TO %I USING (current_setting('app.help_staff', true) = 'on') WITH CHECK (current_setting('app.help_staff', true) = 'on')$p$, rel, current_user);
  END LOOP;
  EXECUTE format($p$CREATE POLICY help_staff_count ON public.workspace_members FOR SELECT TO %I USING (current_setting('app.help_staff', true) = 'on')$p$, current_user);
END $$;--> statement-breakpoint
GRANT SELECT, INSERT (user_id, client_key, kind, body, weight, topic, details) ON public.help_reports TO harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT (report_id, author_id, body) ON public.help_messages TO harvest_app;--> statement-breakpoint
GRANT SELECT (id, report_id, created_at, removed_at), INSERT (report_id, bytes) ON public.help_pictures TO harvest_app;--> statement-breakpoint
GRANT SELECT, UPDATE (read_at) ON public.help_notices TO harvest_app;--> statement-breakpoint
GRANT SELECT ON public.help_issues, public.help_news TO harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT (issue_id, user_id), DELETE ON public.help_issue_votes TO harvest_app;--> statement-breakpoint
CREATE POLICY help_own ON public.help_reports FOR SELECT TO harvest_app USING (user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY help_send ON public.help_reports FOR INSERT TO harvest_app WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '') AND state = 'received');--> statement-breakpoint
CREATE POLICY help_own ON public.help_messages FOR SELECT TO harvest_app
  USING (EXISTS (SELECT 1 FROM public.help_reports r WHERE r.id = report_id AND r.user_id = nullif(current_setting('app.user_id', true), '')));--> statement-breakpoint
CREATE POLICY help_send ON public.help_messages FOR INSERT TO harvest_app
  WITH CHECK (NOT from_staff AND removed_at IS NULL AND author_id = nullif(current_setting('app.user_id', true), '') AND length(body) > 0
    AND EXISTS (SELECT 1 FROM public.help_reports r WHERE r.id = report_id AND r.user_id = nullif(current_setting('app.user_id', true), '')));--> statement-breakpoint
CREATE POLICY help_own ON public.help_pictures FOR SELECT TO harvest_app
  USING (EXISTS (SELECT 1 FROM public.help_reports r WHERE r.id = report_id AND r.user_id = nullif(current_setting('app.user_id', true), '')));--> statement-breakpoint
CREATE POLICY help_send ON public.help_pictures FOR INSERT TO harvest_app
  WITH CHECK (bytes IS NOT NULL AND EXISTS (SELECT 1 FROM public.help_reports r WHERE r.id = report_id AND r.user_id = nullif(current_setting('app.user_id', true), '')));--> statement-breakpoint
CREATE POLICY help_own ON public.help_notices FOR SELECT TO harvest_app USING (user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY help_read ON public.help_notices FOR UPDATE TO harvest_app USING (user_id = nullif(current_setting('app.user_id', true), '')) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY help_published ON public.help_issues FOR SELECT TO harvest_app USING (published_at IS NOT NULL);--> statement-breakpoint
CREATE POLICY help_published ON public.help_news FOR SELECT TO harvest_app USING (published_at IS NOT NULL);--> statement-breakpoint
CREATE POLICY help_own ON public.help_issue_votes FOR SELECT TO harvest_app USING (user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY help_vote ON public.help_issue_votes FOR INSERT TO harvest_app
  WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '') AND EXISTS (SELECT 1 FROM public.help_issues i WHERE i.id = issue_id AND i.published_at IS NOT NULL));--> statement-breakpoint
CREATE POLICY help_unvote ON public.help_issue_votes FOR DELETE TO harvest_app USING (user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
-- Ten reports a day per person; three pictures a report; fifty messages a day. Counted here, so no route can pass them.
CREATE FUNCTION public.help_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.help_staff', true); actor text := nullif(current_setting('app.user_id', true), ''); held integer;
BEGIN
  PERFORM set_config('app.help_staff', 'on', true);
  IF TG_TABLE_NAME = 'help_reports' THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('help:' || NEW.user_id, 0));
    -- A second send of the same report reaches the unique key, not the limit.
    SELECT count(*) INTO held FROM public.help_reports WHERE user_id = NEW.user_id AND created_at > now() - interval '24 hours' AND client_key <> NEW.client_key;
    IF held >= 10 THEN RAISE EXCEPTION 'help_limit' USING ERRCODE = 'P0001'; END IF;
    NEW.created_at := now(); NEW.last_message_at := now();
  ELSIF TG_TABLE_NAME = 'help_messages' THEN
    IF NOT NEW.from_staff THEN
      PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('help:' || coalesce(actor, ''), 0));
      SELECT count(*) INTO held FROM public.help_messages WHERE author_id = NEW.author_id AND NOT from_staff AND created_at > now() - interval '24 hours';
      IF held >= 50 THEN RAISE EXCEPTION 'help_limit' USING ERRCODE = 'P0001'; END IF;
    END IF;
    NEW.created_at := now();
    UPDATE public.help_reports SET last_message_at = now() WHERE id = NEW.report_id;
  ELSE
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('help-picture:' || NEW.report_id::text, 0));
    SELECT count(*) INTO held FROM public.help_pictures WHERE report_id = NEW.report_id;
    IF held >= 3 THEN RAISE EXCEPTION 'help_limit' USING ERRCODE = 'P0001'; END IF;
    NEW.created_at := now();
  END IF;
  PERFORM set_config('app.help_staff', coalesce(prior, ''), true);
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.help_guard() FROM PUBLIC;--> statement-breakpoint
CREATE TRIGGER help_reports_guard BEFORE INSERT ON public.help_reports FOR EACH ROW EXECUTE FUNCTION public.help_guard();--> statement-breakpoint
CREATE TRIGGER help_messages_guard BEFORE INSERT ON public.help_messages FOR EACH ROW EXECUTE FUNCTION public.help_guard();--> statement-breakpoint
CREATE TRIGGER help_pictures_guard BEFORE INSERT ON public.help_pictures FOR EACH ROW EXECUTE FUNCTION public.help_guard();--> statement-breakpoint
-- A person's own picture, for that person.
CREATE FUNCTION public.help_own_picture(p_id uuid) RETURNS bytea LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.help_staff', true); actor text := nullif(current_setting('app.user_id', true), ''); result bytea;
BEGIN
  PERFORM set_config('app.help_staff', 'on', true);
  SELECT p.bytes INTO result FROM public.help_pictures p JOIN public.help_reports r ON r.id = p.report_id WHERE p.id = p_id AND r.user_id = actor AND p.removed_at IS NULL;
  PERFORM set_config('app.help_staff', coalesce(prior, ''), true);
  RETURN result;
END $$;--> statement-breakpoint
-- Published known issues with how many people they happen to; never who.
CREATE FUNCTION public.help_known_issues() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.help_staff', true); actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  IF actor IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.help_staff', 'on', true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'body', i.body, 'state', i.state, 'since', i.published_at, 'updatedAt', i.updated_at,
      'count', (SELECT count(*) FROM public.help_issue_votes v WHERE v.issue_id = i.id),
      'mine', EXISTS (SELECT 1 FROM public.help_issue_votes v WHERE v.issue_id = i.id AND v.user_id = actor)) ORDER BY i.published_at DESC, i.id), '[]'::jsonb)
    INTO result FROM public.help_issues i WHERE i.published_at IS NOT NULL;
  PERFORM set_config('app.help_staff', coalesce(prior, ''), true);
  RETURN result;
END $$;--> statement-breakpoint
-- Staff. Every function checks the signed-in person's role and writes a staff audit row. Publishing is for Admin and Owner.
CREATE FUNCTION public.help_staff_open_scope(p_publish boolean) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); role text;
BEGIN
  role := public.platform_staff_role(actor);
  IF role IS NULL OR (p_publish AND role NOT IN ('admin', 'owner')) THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.help_staff', 'on', true);
  RETURN actor;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.help_staff_open_scope(boolean) FROM PUBLIC, harvest_app;--> statement-breakpoint
-- The list counts the sender's ministries and names nobody; the name stands only in the opened report.
CREATE FUNCTION public.help_staff_list(p_state text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.help_staff_open_scope(false); result jsonb;
BEGIN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'state', r.state, 'start', left(r.body, 140), 'weight', r.weight, 'topic', r.topic, 'screen', r.details->>'screen', 'createdAt', r.created_at, 'lastMessageAt', r.last_message_at,
      'ministries', (SELECT count(DISTINCT m.tenant_id) FROM public.workspace_members m WHERE m.user_id = r.user_id)) ORDER BY r.last_message_at DESC, r.id), '[]'::jsonb) INTO result
    FROM (SELECT * FROM public.help_reports h WHERE p_state IS NULL OR h.state = p_state ORDER BY h.last_message_at DESC, h.id LIMIT 200) r;
  PERFORM public.platform_staff_log(actor, 'help.list', 'help_report', coalesce(p_state, 'all'), NULL);
  PERFORM set_config('app.help_staff', '', true);
  RETURN result;
END $$;--> statement-breakpoint
CREATE FUNCTION public.help_staff_report(p_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.help_staff_open_scope(false); result jsonb;
BEGIN
  SELECT jsonb_build_object('id', r.id, 'kind', r.kind, 'state', r.state, 'body', r.body, 'weight', r.weight, 'topic', r.topic, 'details', r.details, 'createdAt', r.created_at,
      'sender', (SELECT u.name FROM public.users u WHERE u.id = r.user_id),
      'ministries', (SELECT count(DISTINCT m.tenant_id) FROM public.workspace_members m WHERE m.user_id = r.user_id),
      'messages', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'fromStaff', m.from_staff, 'body', m.body, 'createdAt', m.created_at, 'removed', m.removed_at IS NOT NULL) ORDER BY m.created_at, m.id), '[]'::jsonb)
        FROM public.help_messages m WHERE m.report_id = r.id),
      'pictures', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'removed', p.removed_at IS NOT NULL) ORDER BY p.created_at, p.id), '[]'::jsonb) FROM public.help_pictures p WHERE p.report_id = r.id))
    INTO result FROM public.help_reports r WHERE r.id = p_id;
  IF result IS NOT NULL THEN PERFORM public.platform_staff_log(actor, 'help.open', 'help_report', p_id::text, NULL); END IF;
  PERFORM set_config('app.help_staff', '', true);
  RETURN result;
END $$;--> statement-breakpoint
-- Each opening of a picture is written down.
CREATE FUNCTION public.help_staff_picture(p_id uuid) RETURNS bytea LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.help_staff_open_scope(false); result bytea;
BEGIN
  SELECT p.bytes INTO result FROM public.help_pictures p WHERE p.id = p_id AND p.removed_at IS NULL;
  IF result IS NOT NULL THEN PERFORM public.platform_staff_log(actor, 'help.picture', 'help_picture', p_id::text, NULL); END IF;
  PERFORM set_config('app.help_staff', '', true);
  RETURN result;
END $$;--> statement-breakpoint
-- An answer, a change of state, or both. The person's notice is written here.
CREATE FUNCTION public.help_staff_answer(p_id uuid, p_body text, p_state text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.help_staff_open_scope(false); report public.help_reports; done boolean := false;
BEGIN
  SELECT * INTO report FROM public.help_reports WHERE id = p_id FOR UPDATE;
  IF FOUND THEN
    done := true;
    IF nullif(btrim(coalesce(p_body, '')), '') IS NOT NULL THEN
      INSERT INTO public.help_messages(report_id, from_staff, author_id, body) VALUES (p_id, true, actor, p_body);
      INSERT INTO public.help_notices(user_id, report_id, kind) VALUES (report.user_id, p_id, 'answer');
      PERFORM public.platform_staff_log(actor, 'help.answer', 'help_report', p_id::text, NULL);
    END IF;
    IF p_state IS NOT NULL AND p_state <> report.state THEN
      UPDATE public.help_reports SET state = p_state, last_message_at = now() WHERE id = p_id;
      INSERT INTO public.help_notices(user_id, report_id, kind) VALUES (report.user_id, p_id, 'state');
      PERFORM public.platform_staff_log(actor, 'help.state', 'help_report', p_id::text, NULL);
    END IF;
  END IF;
  PERFORM set_config('app.help_staff', '', true);
  RETURN done;
END $$;--> statement-breakpoint
-- Takes away words or a picture that name other people; the person sees that it was removed.
CREATE FUNCTION public.help_staff_remove(p_kind text, p_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.help_staff_open_scope(false); hit integer := 0;
BEGIN
  IF p_kind = 'message' THEN
    UPDATE public.help_messages SET body = '', removed_at = now() WHERE id = p_id AND removed_at IS NULL;
  ELSIF p_kind = 'picture' THEN
    UPDATE public.help_pictures SET bytes = NULL, removed_at = now() WHERE id = p_id AND removed_at IS NULL;
  END IF;
  GET DIAGNOSTICS hit = ROW_COUNT;
  IF hit > 0 THEN PERFORM public.platform_staff_log(actor, 'help.remove', 'help_' || p_kind, p_id::text, NULL); END IF;
  PERFORM set_config('app.help_staff', '', true);
  RETURN hit > 0;
END $$;--> statement-breakpoint
-- Known issues and What's new, drafts included, for staff.
CREATE FUNCTION public.help_staff_published() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.help_staff_open_scope(false); result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'issues', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'body', i.body, 'state', i.state, 'published', i.published_at IS NOT NULL,
      'count', (SELECT count(*) FROM public.help_issue_votes v WHERE v.issue_id = i.id)) ORDER BY i.updated_at DESC, i.id), '[]'::jsonb) FROM public.help_issues i),
    'news', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'picture', n.picture, 'published', n.published_at IS NOT NULL, 'updatedAt', n.updated_at) ORDER BY n.updated_at DESC, n.id), '[]'::jsonb) FROM public.help_news n))
    INTO result;
  PERFORM set_config('app.help_staff', '', true);
  RETURN result;
END $$;--> statement-breakpoint
CREATE FUNCTION public.help_staff_publish(p_kind text, p_id uuid, p_title text, p_body text, p_state text, p_published boolean, p_picture text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.help_staff_open_scope(true); result uuid;
BEGIN
  IF p_kind = 'issue' THEN
    IF p_id IS NULL THEN INSERT INTO public.help_issues(title, body, state, published_at) VALUES (p_title, p_body, coalesce(p_state, 'received'), CASE WHEN p_published THEN now() END) RETURNING id INTO result;
    ELSE UPDATE public.help_issues SET title = p_title, body = p_body, state = coalesce(p_state, state), published_at = CASE WHEN p_published THEN coalesce(published_at, now()) END, updated_at = now() WHERE id = p_id RETURNING id INTO result; END IF;
  ELSIF p_kind = 'news' THEN
    IF p_id IS NULL THEN INSERT INTO public.help_news(title, body, picture, published_at) VALUES (p_title, p_body, p_picture, CASE WHEN p_published THEN now() END) RETURNING id INTO result;
    ELSE UPDATE public.help_news SET title = p_title, body = p_body, picture = p_picture, published_at = CASE WHEN p_published THEN coalesce(published_at, now()) END, updated_at = now() WHERE id = p_id RETURNING id INTO result; END IF;
  END IF;
  IF result IS NOT NULL THEN PERFORM public.platform_staff_log(actor, 'help.publish', 'help_' || p_kind, result::text, NULL); END IF;
  PERFORM set_config('app.help_staff', '', true);
  RETURN result;
END $$;--> statement-breakpoint
-- Fixed reports leave twelve months after the last message. For the worker; the job is off until the scheduled runner is on.
CREATE FUNCTION public.help_purge() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE gone integer;
BEGIN
  PERFORM set_config('app.help_staff', 'on', true);
  DELETE FROM public.help_reports WHERE state = 'fixed' AND last_message_at < now() - interval '12 months';
  GET DIAGNOSTICS gone = ROW_COUNT;
  PERFORM set_config('app.help_staff', '', true);
  RETURN gone;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.help_own_picture(uuid), public.help_known_issues(), public.help_staff_list(text), public.help_staff_report(uuid), public.help_staff_picture(uuid),
  public.help_staff_answer(uuid, text, text), public.help_staff_remove(text, uuid), public.help_staff_published(), public.help_staff_publish(text, uuid, text, text, text, boolean, text), public.help_purge() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.help_own_picture(uuid), public.help_known_issues(), public.help_staff_list(text), public.help_staff_report(uuid), public.help_staff_picture(uuid),
  public.help_staff_answer(uuid, text, text), public.help_staff_remove(text, uuid), public.help_staff_published(), public.help_staff_publish(text, uuid, text, text, text, boolean, text) TO harvest_app;--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN GRANT EXECUTE ON FUNCTION public.help_purge() TO harvest_worker; END IF;
END $$;--> statement-breakpoint
-- A person's reports, messages and "me too" are part of Download my data and go with their account. Staff authorship is detached.
DO $$
DECLARE definition text; patched text; rel text;
  me constant text := $m$nullif(current_setting('app.user_id', true), '')$m$;
  live constant text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$;
BEGIN
  FOREACH rel IN ARRAY ARRAY['help_reports','help_notices','help_issue_votes'] LOOP
    EXECUTE format('CREATE POLICY account_erase_own ON public.%I TO %I USING (user_id = %s AND %s)', rel, current_user, me, live);
    EXECUTE format($p$CREATE POLICY export_personal_entry ON public.%I FOR SELECT TO %I USING (current_setting('app.account_export', true) = 'on' AND user_id = %s)$p$, rel, current_user, me);
  END LOOP;
  EXECUTE format('CREATE POLICY account_erase_own ON public.help_messages TO %I USING ((author_id IS NULL OR author_id = %s) AND %s) WITH CHECK (author_id IS NULL)', current_user, me, live);
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.help_messages FOR SELECT TO %I USING (current_setting('app.account_export', true) = 'on'
    AND EXISTS (SELECT 1 FROM public.help_reports r WHERE r.id = report_id AND r.user_id = %s))$p$, current_user, me);
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, $a$SELECT 'personalPins',$a$, $s$SELECT 'helpReports', coalesce(jsonb_agg(jsonb_build_object('kind', r.kind, 'state', r.state, 'text', r.body, 'weight', r.weight, 'topic', r.topic, 'details', r.details, 'sentAt', r.created_at,
      'messages', (SELECT coalesce(jsonb_agg(jsonb_build_object('fromHarvest', m.from_staff, 'text', m.body, 'at', m.created_at) ORDER BY m.created_at), '[]') FROM public.help_messages m WHERE m.report_id = r.id))), '[]') FROM public.help_reports r WHERE r.user_id = actor
    UNION ALL SELECT 'helpMeToo', coalesce(jsonb_agg(jsonb_build_object('issueId', v.issue_id, 'at', v.created_at)), '[]') FROM public.help_issue_votes v WHERE v.user_id = actor
    UNION ALL SELECT 'personalPins',$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing help export anchor'; END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $s$DELETE FROM public.help_issue_votes WHERE user_id = actor;
  DELETE FROM public.help_reports WHERE user_id = actor;
  UPDATE public.help_messages SET author_id = NULL WHERE author_id = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing help deletion anchor'; END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
SELECT public.account_guard_table('public.help_reports', 'user_id'), public.account_guard_table('public.help_issue_votes', 'user_id'), public.account_guard_table('public.help_messages', 'author_id');
--> statement-breakpoint
-- The policies above read app.help_staff, so every scope reset that clears the definer flags must clear it too (as 0261 did). The anchor must match once in each.
DO $reset$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.access_target') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_catalog.pg_get_functiondef(signature::regprocedure);
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
      RAISE EXCEPTION 'expected one access_target anchor in %', signature;
    END IF;
    EXECUTE pg_catalog.replace(definition, anchor, anchor || quote_literal('app.help_staff') || ',');
  END LOOP;
END
$reset$;
