-- Book a meeting (docs/design/reference/booking/README.md, 26 Dec 2026). The database refuses two bookings of one time; visitors reach it only through the
-- functions below, and the server offers it to real visitors only once the collection gate says yes.
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;--> statement-breakpoint
CREATE TABLE "booking_days_off" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"from_day" date NOT NULL,
	"to_day" date NOT NULL,
	"label" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking_kinds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"host_user_id" text NOT NULL,
	"name" text NOT NULL,
	"minutes" integer NOT NULL,
	"place" text NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"directions" text DEFAULT '' NOT NULL,
	"break_minutes" integer NOT NULL,
	"notice_hours" integer NOT NULL,
	"max_per_day" integer NOT NULL,
	"email_booked" boolean DEFAULT true NOT NULL,
	"email_day_before" boolean DEFAULT true NOT NULL,
	"email_hour_before" boolean DEFAULT true NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking_mails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"booking_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"to_whom" text NOT NULL,
	"link_version" integer NOT NULL,
	"send_after" timestamp with time zone NOT NULL,
	"claimed_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking_members" (
	"tenant_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"offered" boolean DEFAULT false NOT NULL,
	"time_zone" text NOT NULL,
	"hours" jsonb NOT NULL,
	"hide_busy" boolean DEFAULT true NOT NULL,
	"video_provider" text,
	"video_link" text,
	"waiting_room_seen" boolean DEFAULT false NOT NULL,
	CONSTRAINT "booking_members_tenant_id_user_id_pk" PRIMARY KEY("tenant_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"kind_id" uuid,
	"host_user_id" text,
	"kind_name" text NOT NULL,
	"minutes" integer NOT NULL,
	"place" text NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"directions" text DEFAULT '' NOT NULL,
	"break_minutes" integer NOT NULL,
	"user_id" text,
	"contact_id" uuid,
	"address_hash" text NOT NULL,
	"name" text NOT NULL,
	"email_sealed" text,
	"phone_sealed" text,
	"note" text,
	"code_hash" text,
	"code_tries" integer DEFAULT 0 NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"busy_until" timestamp with time zone,
	"visitor_zone" text NOT NULL,
	"status" text NOT NULL,
	"hold_expires_at" timestamp with time zone,
	"link_version" integer DEFAULT 1 NOT NULL,
	"request_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_status" CHECK ("bookings"."status" in ('held','booked','cancelled')),
	CONSTRAINT "bookings_times" CHECK ("bookings"."ends_at" > "bookings"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "contact_first_sources" DROP CONSTRAINT "contact_first_sources_kind";--> statement-breakpoint
ALTER TABLE "contact_source_events" DROP CONSTRAINT "contact_sources_contract";--> statement-breakpoint
ALTER TABLE "booking_days_off" ADD CONSTRAINT "booking_days_off_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_days_off" ADD CONSTRAINT "booking_days_off_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_kinds" ADD CONSTRAINT "booking_kinds_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_kinds" ADD CONSTRAINT "booking_kinds_host_user_id_users_id_fk" FOREIGN KEY ("host_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_mails" ADD CONSTRAINT "booking_mails_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_mails" ADD CONSTRAINT "booking_mails_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_members" ADD CONSTRAINT "booking_members_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_members" ADD CONSTRAINT "booking_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_kind_id_booking_kinds_id_fk" FOREIGN KEY ("kind_id") REFERENCES "public"."booking_kinds"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_host_user_id_users_id_fk" FOREIGN KEY ("host_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_days_off_member_idx" ON "booking_days_off" USING btree ("tenant_id","user_id");--> statement-breakpoint
CREATE INDEX "booking_kinds_host_idx" ON "booking_kinds" USING btree ("tenant_id","host_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "booking_mails_once" ON "booking_mails" USING btree ("booking_id","kind","to_whom","link_version");--> statement-breakpoint
CREATE INDEX "booking_mails_due_idx" ON "booking_mails" USING btree ("send_after");--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_request_key" ON "bookings" USING btree ("tenant_id","request_id");--> statement-breakpoint
CREATE INDEX "bookings_starts_idx" ON "bookings" USING btree ("tenant_id","starts_at");--> statement-breakpoint
ALTER TABLE "contact_first_sources" ADD CONSTRAINT "contact_first_sources_kind" CHECK ("contact_first_sources"."kind" in ('manual', 'csv_import', 'connect', 'form', 'ad_lead', 'booking'));--> statement-breakpoint
ALTER TABLE "contact_source_events" ADD CONSTRAINT "contact_sources_contract" CHECK (("contact_source_events"."kind" <> 'ad_lead' and ((("contact_source_events"."kind" = 'manual' and "contact_source_events"."outcome" = 'created' and "contact_source_events"."import_id" is null and "contact_source_events"."row_number" is null and "contact_source_events"."reverted_at" is null and "contact_source_events"."response_id" is null and "contact_source_events"."entry_route" is null) or ("contact_source_events"."kind" = 'csv_import' and "contact_source_events"."outcome" in ('created','updated') and "contact_source_events"."import_id" is not null and "contact_source_events"."row_number" is not null and "contact_source_events"."row_number" > 0 and "contact_source_events"."response_id" is null and "contact_source_events"."entry_route" is null) or ("contact_source_events"."kind" = 'connect' and "contact_source_events"."outcome" in ('created','updated') and "contact_source_events"."import_id" is null and "contact_source_events"."row_number" is null and "contact_source_events"."reverted_at" is null and "contact_source_events"."response_id" is not null and "contact_source_events"."entry_route" is not null and "contact_source_events"."entry_route" in ('qr','short'))) and "contact_source_events"."crm_form_response_id" is null or ("contact_source_events"."kind" = 'form' and "contact_source_events"."outcome" in ('created','updated') and "contact_source_events"."import_id" is null and "contact_source_events"."row_number" is null and "contact_source_events"."reverted_at" is null and "contact_source_events"."response_id" is null and "contact_source_events"."entry_route" is null and "contact_source_events"."crm_form_response_id" is not null))) or ("contact_source_events"."kind" = 'ad_lead' and "contact_source_events"."outcome" in ('created','updated') and "contact_source_events"."import_id" is null and "contact_source_events"."row_number" is null and "contact_source_events"."reverted_at" is null and "contact_source_events"."response_id" is null and "contact_source_events"."entry_route" is null and "contact_source_events"."crm_form_response_id" is null) or ("contact_source_events"."kind" = 'booking' and "contact_source_events"."outcome" in ('created','updated') and "contact_source_events"."import_id" is null and "contact_source_events"."row_number" is null and "contact_source_events"."reverted_at" is null and "contact_source_events"."response_id" is null and "contact_source_events"."entry_route" is null and "contact_source_events"."crm_form_response_id" is null));--> statement-breakpoint
-- One person is never in two meetings at once, breaks included, across every ministry they serve. A held time counts; a cancelled one does not.
ALTER TABLE public.bookings ADD CONSTRAINT bookings_no_overlap EXCLUDE USING gist (host_user_id WITH =, tstzrange(starts_at, busy_until) WITH &&) WHERE (status <> 'cancelled');--> statement-breakpoint
CREATE FUNCTION public.booking_busy_until() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.booking_definer', true), '');
BEGIN
  NEW.busy_until := NEW.ends_at + make_interval(mins => NEW.break_minutes);
  -- Somebody else's meeting now: the link the person holds is replaced with the mail that says so.
  IF TG_OP = 'UPDATE' AND NEW.host_user_id IS NOT NULL AND NEW.host_user_id IS DISTINCT FROM OLD.host_user_id AND NEW.link_version = OLD.link_version THEN
    NEW.link_version := OLD.link_version + 1;
  END IF;
  -- A hold that ran out takes no time from anyone, whoever is writing.
  IF NEW.host_user_id IS NOT NULL AND NEW.status <> 'cancelled' THEN
    PERFORM set_config('app.booking_definer', 'on', true);
    DELETE FROM public.bookings WHERE host_user_id = NEW.host_user_id AND status = 'held' AND hold_expires_at <= clock_timestamp() AND id <> NEW.id;
    PERFORM set_config('app.booking_definer', previous, true);
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER booking_busy_until BEFORE INSERT OR UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.booking_busy_until();--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['booking_members','booking_days_off','booking_kinds','bookings','booking_mails'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, harvest_app', t);
    EXECUTE format($p$CREATE POLICY booking_definer ON public.%I TO %I USING (current_setting('app.booking_definer', true) = 'on') WITH CHECK (current_setting('app.booking_definer', true) = 'on')$p$, t, current_user);
  END LOOP;
  -- What the definers read of other tables, and the person they save, only while they say so.
  FOREACH t IN ARRAY ARRAY['bio_pages','workspaces','workspace_members','users','events','event_rsvps','volunteers','volunteer_slots','volunteer_assignments','ministry_closings','contacts','contact_identifiers','contact_source_events'] LOOP
    IF (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = ('public.' || t)::regclass) THEN
      EXECUTE format($p$CREATE POLICY booking_definer_read ON public.%I FOR SELECT TO %I USING (current_setting('app.booking_definer', true) = 'on')$p$, t, current_user);
    END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['contacts','contact_identifiers','contact_source_events'] LOOP
    EXECUTE format($p$CREATE POLICY booking_definer_person ON public.%I FOR INSERT TO %I WITH CHECK (current_setting('app.booking_definer', true) = 'on' AND tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$p$, t, current_user);
  END LOOP;
END $$;--> statement-breakpoint
-- The team. A member sees and changes their own; owners and admins everybody's. Nothing here is a grantable area.
GRANT SELECT, INSERT, UPDATE ON public.booking_members, public.booking_kinds TO harvest_app;
GRANT DELETE ON public.booking_kinds, public.booking_days_off TO harvest_app;
GRANT SELECT, INSERT ON public.booking_days_off TO harvest_app;
GRANT SELECT ON public.bookings, public.booking_mails TO harvest_app;
GRANT UPDATE (host_user_id, kind_id, starts_at, ends_at, status, link_version) ON public.bookings TO harvest_app;
GRANT UPDATE (read_at) ON public.booking_mails TO harvest_app;--> statement-breakpoint
DO $$
DECLARE t record;
  team constant text := $q$EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = %1$I.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '')
    AND (%1$I.%2$I = m.user_id OR public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner','admin')))$q$;
BEGIN
  FOR t IN SELECT * FROM (VALUES ('booking_members','user_id'), ('booking_days_off','user_id'), ('booking_kinds','host_user_id'), ('bookings','host_user_id')) v(name, col) LOOP
    EXECUTE format($f$CREATE POLICY booking_team ON public.%1$I TO harvest_app USING (%1$I.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND %2$s) WITH CHECK (%1$I.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND %2$s)$f$, t.name, format(team, t.name, t.col));
  END LOOP;
END $$;
CREATE POLICY booking_own_notice ON public.booking_mails TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND to_whom = 'member' AND EXISTS (SELECT FROM public.bookings b WHERE b.id = booking_id AND b.host_user_id = nullif(current_setting('app.user_id', true), '')))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND to_whom = 'member');--> statement-breakpoint
-- A booking's mails, and the member's notice with them. Each is written once for a link version, so none is sent twice; a move or cancel drops what was not sent.
CREATE FUNCTION public.booking_queue() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE k public.booking_kinds%ROWTYPE; event text; previous text := coalesce(current_setting('app.booking_definer', true), '');
BEGIN
  IF NEW.status = 'booked' AND (TG_OP = 'INSERT' OR OLD.status = 'held') THEN event := 'booked';
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'booked' AND NEW.status = 'cancelled' THEN event := 'cancelled';
  -- A member who left decides nothing: the person hears when an owner keeps, moves or cancels it.
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'booked' AND NEW.host_user_id IS NOT NULL AND (NEW.starts_at IS DISTINCT FROM OLD.starts_at OR NEW.host_user_id IS DISTINCT FROM OLD.host_user_id) THEN event := 'moved';
  ELSE RETURN NULL; END IF;
  PERFORM set_config('app.booking_definer', 'on', true);
  SELECT * INTO k FROM public.booking_kinds WHERE id = NEW.kind_id;
  DELETE FROM public.booking_mails WHERE booking_id = NEW.id AND to_whom = 'visitor' AND sent_at IS NULL;
  -- Another member's notices are not the new member's.
  IF TG_OP = 'UPDATE' AND NEW.host_user_id IS DISTINCT FROM OLD.host_user_id THEN DELETE FROM public.booking_mails WHERE booking_id = NEW.id AND to_whom = 'member'; END IF;
  DELETE FROM public.booking_mails WHERE booking_id = NEW.id AND to_whom = 'member' AND sent_at IS NULL AND kind IN ('day_before','hour_before');
  INSERT INTO public.booking_mails (tenant_id, booking_id, kind, to_whom, link_version, send_after)
    SELECT NEW.tenant_id, NEW.id, x.kind, x.to_whom, NEW.link_version, x.send_after
    FROM (VALUES
      (event, 'visitor', clock_timestamp(), event <> 'booked' OR coalesce(k.email_booked, true)),
      (CASE WHEN event = 'booked' OR (TG_OP = 'UPDATE' AND NEW.host_user_id IS DISTINCT FROM OLD.host_user_id) THEN 'team' ELSE event END, 'member', clock_timestamp(), NEW.host_user_id IS NOT NULL),
      ('day_before', 'visitor', NEW.starts_at - interval '24 hours', event <> 'cancelled' AND coalesce(k.email_day_before, true)),
      ('day_before', 'member', NEW.starts_at - interval '24 hours', event <> 'cancelled' AND coalesce(k.email_day_before, true) AND NEW.host_user_id IS NOT NULL),
      ('hour_before', 'visitor', NEW.starts_at - interval '1 hour', event <> 'cancelled' AND coalesce(k.email_hour_before, true)),
      ('hour_before', 'member', NEW.starts_at - interval '1 hour', event <> 'cancelled' AND coalesce(k.email_hour_before, true) AND NEW.host_user_id IS NOT NULL)
    ) x(kind, to_whom, send_after, wanted)
    WHERE x.wanted AND (x.kind NOT IN ('day_before','hour_before') OR x.send_after > clock_timestamp())
    ON CONFLICT DO NOTHING;
  PERFORM set_config('app.booking_definer', previous, true);
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER booking_queue AFTER INSERT OR UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.booking_queue();--> statement-breakpoint
-- A member who leaves: their coming bookings wait for an owner, and their own settings go.
CREATE FUNCTION public.booking_member_left() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.booking_definer', true), '');
BEGIN
  PERFORM set_config('app.booking_definer', 'on', true);
  -- A time only held is let go: it never becomes a meeting with someone who may not offer one.
  DELETE FROM public.bookings WHERE tenant_id = OLD.tenant_id AND host_user_id = OLD.user_id AND status = 'held';
  UPDATE public.bookings SET host_user_id = NULL WHERE tenant_id = OLD.tenant_id AND host_user_id = OLD.user_id AND starts_at > clock_timestamp();
  DELETE FROM public.booking_members WHERE tenant_id = OLD.tenant_id AND user_id = OLD.user_id;
  DELETE FROM public.booking_days_off WHERE tenant_id = OLD.tenant_id AND user_id = OLD.user_id;
  DELETE FROM public.booking_kinds WHERE tenant_id = OLD.tenant_id AND host_user_id = OLD.user_id;
  PERFORM set_config('app.booking_definer', previous, true);
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER booking_member_left AFTER DELETE ON public.workspace_members FOR EACH ROW EXECUTE FUNCTION public.booking_member_left();--> statement-breakpoint
-- A guest offers no meetings and sees none: somebody lowered to guest is treated like someone who left.
CREATE TRIGGER booking_member_guest AFTER UPDATE OF role_id ON public.workspace_members FOR EACH ROW
  WHEN (NEW.role_id IN ('guest', 'campaign_guest') AND OLD.role_id NOT IN ('guest', 'campaign_guest')) EXECUTE FUNCTION public.booking_member_left();--> statement-breakpoint
-- What a public page needs to work out free times: only members who said yes, with an open meeting. The server turns this into free times; nothing of it
-- leaves the server as it is. Null for an unknown page and a closing ministry.
CREATE FUNCTION public.booking_public(p_handle text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE target uuid; result jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.booking_definer', 'on', true);
  SELECT b.tenant_id INTO target FROM public.bio_pages b WHERE b.handle = p_handle AND b.status = 'published'
    AND NOT EXISTS (SELECT FROM public.ministry_closings c WHERE c.tenant_id = b.tenant_id);
  IF target IS NOT NULL THEN
    SELECT jsonb_build_object('tenantId', target, 'ministry', (SELECT w.name FROM public.workspaces w WHERE w.tenant_id = target), 'members', coalesce(jsonb_agg(x.member ORDER BY x.name), '[]'::jsonb)) INTO result
    FROM (
      SELECT u.name, jsonb_build_object('userId', m.user_id, 'name', u.name, 'timeZone', m.time_zone, 'hours', m.hours, 'videoProvider', m.video_provider,
        'daysOff', coalesce((SELECT jsonb_agg(jsonb_build_object('from', d.from_day, 'to', d.to_day)) FROM public.booking_days_off d WHERE d.tenant_id = target AND d.user_id = m.user_id), '[]'::jsonb),
        'kinds', coalesce((SELECT jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'minutes', k.minutes, 'place', k.place, 'address', k.address,
            'breakMinutes', k.break_minutes, 'noticeHours', k.notice_hours, 'maxPerDay', k.max_per_day) ORDER BY k.created_at)
          FROM public.booking_kinds k WHERE k.tenant_id = target AND k.host_user_id = m.user_id AND k.active AND (k.place <> 'video' OR m.video_link IS NOT NULL)), '[]'::jsonb),
        -- Taken: bookings and holds that still stand (of any ministry this person serves), and, where they chose it, their own events and shifts here.
        'busy', coalesce((SELECT jsonb_agg(jsonb_build_object('from', z.f, 'to', z.t, 'id', z.id, 'kind', z.kind, 'here', z.here)) FROM (
            SELECT b.starts_at f, b.busy_until t, b.id, b.kind_id kind, b.tenant_id = target here FROM public.bookings b
              WHERE b.host_user_id = m.user_id AND b.status <> 'cancelled' AND (b.status = 'booked' OR b.hold_expires_at > clock_timestamp()) AND b.busy_until > clock_timestamp() - interval '2 days'
            UNION ALL SELECT e.starts_at, e.ends_at, NULL, NULL, false FROM public.events e JOIN public.event_rsvps r ON r.tenant_id = e.tenant_id AND r.event_id = e.id
              WHERE m.hide_busy AND r.tenant_id = target AND r.user_id = m.user_id AND r.state = 'going' AND e.status = 'published' AND e.ends_at > clock_timestamp()
            UNION ALL SELECT s.starts_at, s.ends_at, NULL, NULL, false FROM public.volunteer_slots s JOIN public.volunteer_assignments a ON a.tenant_id = s.tenant_id AND a.slot_id = s.id
              LEFT JOIN public.volunteers v ON v.tenant_id = a.tenant_id AND v.id = a.volunteer_id
              WHERE m.hide_busy AND s.tenant_id = target AND coalesce(a.user_id, v.user_id, v.account_id) = m.user_id AND s.cancelled_at IS NULL AND s.ends_at > clock_timestamp()
          ) z), '[]'::jsonb)) AS member
      FROM public.booking_members m JOIN public.users u ON u.id = m.user_id
      WHERE m.tenant_id = target AND m.offered AND EXISTS (SELECT FROM public.workspace_members w WHERE w.tenant_id = target AND w.user_id = m.user_id AND w.role_id NOT IN ('guest', 'campaign_guest'))
        AND EXISTS (SELECT FROM public.booking_kinds k WHERE k.tenant_id = target AND k.host_user_id = m.user_id AND k.active AND (k.place <> 'video' OR m.video_link IS NOT NULL))
    ) x;
  END IF;
  PERFORM set_config('app.booking_definer', '', true);
  RETURN result;
END $$;--> statement-breakpoint
-- Holds a time. The server has checked that it is a free time; the constraint and the day's limit are checked here, one at a time per member.
CREATE FUNCTION public.booking_hold(p_kind uuid, p_starts timestamptz, p_zone text, p_name text, p_address text, p_email text, p_phone text, p_note text, p_request uuid, p_minutes integer, p_day_zone text, p_previous uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE k public.booking_kinds%ROWTYPE; b public.bookings%ROWTYPE; old public.bookings%ROWTYPE; answer jsonb; request uuid := p_request;
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.booking_definer', 'on', true);
  SELECT * INTO k FROM public.booking_kinds WHERE id = p_kind AND active;
  IF k.id IS NULL OR NOT EXISTS (SELECT FROM public.booking_members m JOIN public.workspace_members w ON w.tenant_id = m.tenant_id AND w.user_id = m.user_id
      WHERE m.tenant_id = k.tenant_id AND m.user_id = k.host_user_id AND m.offered AND w.role_id NOT IN ('guest', 'campaign_guest')) OR EXISTS (SELECT FROM public.ministry_closings c WHERE c.tenant_id = k.tenant_id) THEN
    answer := jsonb_build_object('outcome', 'not_available');
  ELSE
    PERFORM pg_advisory_xact_lock(hashtext('booking_host'), hashtext(k.host_user_id));
    DELETE FROM public.bookings WHERE status = 'held' AND hold_expires_at <= clock_timestamp() AND host_user_id = k.host_user_id;
    -- A second tap of the same attempt is the same booking.
    SELECT * INTO b FROM public.bookings WHERE tenant_id = k.tenant_id AND request_id = p_request AND address_hash = p_address AND kind_id = k.id AND starts_at = p_starts;
    -- The hold this person already has, named by its own signed token (the server read it): never found by an address.
    SELECT * INTO old FROM public.bookings WHERE id = p_previous AND tenant_id = k.tenant_id AND status = 'held' AND hold_expires_at > clock_timestamp() FOR UPDATE;
    IF b.id IS NOT NULL THEN answer := jsonb_build_object('outcome', b.status, 'id', b.id, 'expiresAt', b.hold_expires_at, 'version', b.link_version, 'created', false);
    ELSIF (SELECT count(*) FROM public.bookings x WHERE x.tenant_id = k.tenant_id AND x.kind_id = k.id AND x.status <> 'cancelled' AND x.id IS DISTINCT FROM old.id
        AND (x.starts_at AT TIME ZONE p_day_zone)::date = (p_starts AT TIME ZONE p_day_zone)::date) >= k.max_per_day THEN
      answer := jsonb_build_object('outcome', 'taken');
    ELSE
      IF EXISTS (SELECT FROM public.bookings x WHERE x.tenant_id = k.tenant_id AND x.request_id = p_request AND x.id IS DISTINCT FROM old.id) THEN request := gen_random_uuid(); END IF;
      BEGIN
        IF old.id IS NOT NULL AND old.address_hash = p_address THEN
          -- The same address keeps its hold, its code and its ten minutes; only what was chosen changes.
          UPDATE public.bookings SET kind_id = k.id, host_user_id = k.host_user_id, kind_name = k.name, minutes = k.minutes, place = k.place, address = k.address, directions = k.directions,
              break_minutes = k.break_minutes, name = p_name, phone_sealed = CASE WHEN k.place = 'phone' THEN p_phone END, note = p_note,
              starts_at = p_starts, ends_at = p_starts + make_interval(mins => k.minutes), visitor_zone = p_zone, request_id = request
            WHERE id = old.id RETURNING * INTO b;
          answer := jsonb_build_object('outcome', 'held', 'id', b.id, 'expiresAt', b.hold_expires_at, 'version', b.link_version, 'created', false, 'kept', true);
        ELSE
          -- Inside this block, so the old hold stays if the new time turns out taken.
          DELETE FROM public.bookings WHERE id = old.id;
          INSERT INTO public.bookings (tenant_id, kind_id, host_user_id, kind_name, minutes, place, address, directions, break_minutes, address_hash, name, email_sealed, phone_sealed, note, starts_at, ends_at, visitor_zone, status, hold_expires_at, request_id)
            VALUES (k.tenant_id, k.id, k.host_user_id, k.name, k.minutes, k.place, k.address, k.directions, k.break_minutes, p_address, p_name, p_email, CASE WHEN k.place = 'phone' THEN p_phone END, p_note,
              p_starts, p_starts + make_interval(mins => k.minutes), p_zone, 'held', clock_timestamp() + make_interval(mins => p_minutes), request)
            RETURNING * INTO b;
          answer := jsonb_build_object('outcome', 'held', 'id', b.id, 'expiresAt', b.hold_expires_at, 'version', b.link_version, 'created', true);
        END IF;
      EXCEPTION WHEN exclusion_violation THEN answer := jsonb_build_object('outcome', 'taken');
      END;
    END IF;
  END IF;
  PERFORM set_config('app.booking_definer', '', true);
  RETURN answer;
END $$;--> statement-breakpoint
-- Whether this attempt already holds a time, so a second press is not told its own time is gone.
CREATE FUNCTION public.booking_attempted(p_request uuid, p_address text, p_kind uuid, p_starts timestamptz) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result boolean;
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.booking_definer', 'on', true);
  -- The same meeting at the same time only: another time under the same request is a new one and must be free like any other.
  SELECT EXISTS (SELECT FROM public.bookings b WHERE b.request_id = p_request AND b.address_hash = p_address AND b.kind_id = p_kind AND b.starts_at = p_starts) INTO result;
  PERFORM set_config('app.booking_definer', '', true);
  RETURN result;
END $$;--> statement-breakpoint
-- The code that confirms a held time's address: set when it is sent, again when asked for again.
CREATE FUNCTION public.booking_code_set(p_id uuid, p_address text, p_code text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE n integer;
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.booking_definer', 'on', true);
  UPDATE public.bookings SET code_hash = p_code, code_tries = 0 WHERE id = p_id AND address_hash = p_address AND status = 'held' AND hold_expires_at > clock_timestamp();
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.booking_definer', '', true);
  RETURN n = 1;
END $$;--> statement-breakpoint
-- What was sealed with a held time, so the server can save the person when it is confirmed.
CREATE FUNCTION public.booking_held(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.booking_definer', 'on', true);
  SELECT jsonb_build_object('email', b.email_sealed, 'phone', b.phone_sealed, 'address', b.address_hash, 'ministry', w.name,
      'live', b.status = 'held' AND b.hold_expires_at > clock_timestamp()) INTO result
    FROM public.bookings b JOIN public.workspaces w ON w.tenant_id = b.tenant_id WHERE b.id = p_id;
  PERFORM set_config('app.booking_definer', '', true);
  RETURN result;
END $$;--> statement-breakpoint
-- Lets go of a hold whose code could not be mailed (the address's mail limit), by the id the server just made.
CREATE FUNCTION public.booking_release(p_id uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.booking_definer', 'on', true);
  DELETE FROM public.bookings WHERE id = p_id AND status = 'held';
  PERFORM set_config('app.booking_definer', '', true);
END $$;--> statement-breakpoint
-- A held time becomes a booking: either the signed-in person whose confirmed address held it (p_code null; the server checked the address), or whoever
-- types the code sent to that address, five tries. The person is saved in People or matched there; no account is made and nobody is signed in.
CREATE FUNCTION public.booking_confirm(p_id uuid, p_address text, p_email text, p_phone text, p_code text, p_open integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); b public.bookings%ROWTYPE; person uuid; made boolean := false; k text; answer jsonb;
  previous_tenant text := coalesce(current_setting('app.tenant_id', true), '');
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.booking_definer', 'on', true);
  SELECT * INTO b FROM public.bookings WHERE id = p_id AND address_hash = p_address FOR UPDATE;
  IF b.id IS NULL THEN answer := jsonb_build_object('outcome', 'expired');
  -- The same press twice, while the hold would still have stood.
  ELSIF b.status = 'booked' AND b.hold_expires_at > clock_timestamp() AND ((p_code IS NOT NULL AND b.code_hash = p_code) OR (p_code IS NULL AND b.user_id = actor)) THEN
    answer := jsonb_build_object('outcome', 'booked', 'id', b.id, 'version', b.link_version);
  ELSIF b.status <> 'held' OR b.hold_expires_at <= clock_timestamp() OR EXISTS (SELECT FROM public.ministry_closings c WHERE c.tenant_id = b.tenant_id) THEN
    answer := jsonb_build_object('outcome', 'expired');
  ELSIF p_code IS NULL AND actor IS NULL THEN answer := jsonb_build_object('outcome', 'expired');
  ELSIF p_code IS NOT NULL AND b.code_hash IS DISTINCT FROM p_code THEN
    IF b.code_tries >= 4 THEN
      DELETE FROM public.bookings WHERE id = b.id;
      answer := jsonb_build_object('outcome', 'expired');
    ELSE
      UPDATE public.bookings SET code_tries = code_tries + 1 WHERE id = b.id;
      answer := jsonb_build_object('outcome', 'wrong_code');
    END IF;
  -- Said only now that the address is proven: nothing about an address is told to anyone who merely typed it.
  ELSIF (SELECT count(*) FROM public.bookings x WHERE x.tenant_id = b.tenant_id AND x.address_hash = p_address AND x.status = 'booked' AND x.ends_at > clock_timestamp()) >= p_open THEN
    DELETE FROM public.bookings WHERE id = b.id;
    answer := jsonb_build_object('outcome', 'limit', 'ministry', (SELECT w.name FROM public.workspaces w WHERE w.tenant_id = b.tenant_id));
  ELSE
    PERFORM set_config('app.tenant_id', b.tenant_id::text, true);
    FOR k IN SELECT key FROM unnest(ARRAY['email:' || p_email, 'phone:' || p_phone]) key WHERE key IS NOT NULL ORDER BY key LOOP
      PERFORM pg_advisory_xact_lock(hashtextextended(b.tenant_id || ':' || k, 0));
    END LOOP;
    SELECT c.id INTO person FROM public.contacts c JOIN public.contact_identifiers i ON i.tenant_id = c.tenant_id AND i.contact_id = c.id
      WHERE c.tenant_id = b.tenant_id AND c.erased_at IS NULL AND i.kind = 'email' AND i.lookup_hash = ANY((SELECT public.crm_identifier_lookup(b.tenant_id, 'email', p_email))::text[]) ORDER BY c.id LIMIT 1;
    IF person IS NULL THEN
      made := true;
      INSERT INTO public.contacts (tenant_id, name) VALUES (b.tenant_id, left(b.name, 100)) RETURNING id INTO person;
      PERFORM public.crm_identifier_insert(b.tenant_id, person, 'email', p_email);
      IF p_phone IS NOT NULL THEN PERFORM public.crm_identifier_insert(b.tenant_id, person, 'phone', p_phone, true); END IF;
      -- The contact insert credits a provisional manual source; the booking replaces it (the hosted-form rule).
      DELETE FROM public.contact_source_events WHERE tenant_id = b.tenant_id AND contact_id = person AND kind = 'manual';
    END IF;
    INSERT INTO public.contact_source_events (tenant_id, contact_id, kind, outcome) VALUES (b.tenant_id, person, 'booking', CASE WHEN made THEN 'created' ELSE 'updated' END);
    UPDATE public.bookings SET user_id = actor, contact_id = person, status = 'booked' WHERE id = b.id;
    PERFORM set_config('app.tenant_id', previous_tenant, true);
    answer := jsonb_build_object('outcome', 'booked', 'id', b.id, 'version', b.link_version);
  END IF;
  PERFORM set_config('app.booking_definer', '', true);
  RETURN answer;
END $$;--> statement-breakpoint
-- The booking behind a signed link (the server checked the signature). An older link, after a move, answers nothing.
CREATE FUNCTION public.booking_read(p_id uuid, p_version integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.booking_definer', 'on', true);
  SELECT jsonb_build_object('id', b.id, 'tenantId', b.tenant_id, 'version', b.link_version, 'status', b.status, 'kindId', b.kind_id, 'kind', b.kind_name, 'minutes', b.minutes, 'place', b.place,
      'address', b.address, 'directions', b.directions, 'hostUserId', b.host_user_id, 'hostName', coalesce(u.name, ''), 'ministry', w.name, 'name', b.name,
      'startsAt', b.starts_at, 'endsAt', b.ends_at, 'timeZone', b.visitor_zone, 'email', b.email_sealed, 'videoLink', m.video_link,
      'memberTimeZone', m.time_zone, 'note', b.note, 'phone', b.phone_sealed,
      -- This booking is what put the person into People.
      'newInPeople', EXISTS (SELECT FROM public.contact_source_events s WHERE s.tenant_id = b.tenant_id AND s.contact_id = b.contact_id AND s.kind = 'booking' AND s.outcome = 'created')
        AND NOT EXISTS (SELECT FROM public.bookings x WHERE x.tenant_id = b.tenant_id AND x.contact_id = b.contact_id AND x.created_at < b.created_at),
      'handle', (SELECT p.handle FROM public.bio_pages p WHERE p.tenant_id = b.tenant_id AND p.status = 'published' LIMIT 1)) INTO result
    FROM public.bookings b JOIN public.workspaces w ON w.tenant_id = b.tenant_id
      LEFT JOIN public.users u ON u.id = b.host_user_id
      LEFT JOIN public.booking_members m ON m.tenant_id = b.tenant_id AND m.user_id = b.host_user_id
    WHERE b.id = p_id AND b.link_version = p_version AND b.status <> 'held' AND NOT EXISTS (SELECT FROM public.ministry_closings c WHERE c.tenant_id = b.tenant_id);
  PERFORM set_config('app.booking_definer', '', true);
  RETURN result;
END $$;--> statement-breakpoint
-- Moving (a new time) or cancelling (null) from the signed link. A move raises the version, so the old link stops. It also stops once the meeting is over.
CREATE FUNCTION public.booking_change(p_id uuid, p_version integer, p_starts timestamptz) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE b public.bookings%ROWTYPE; answer jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.booking_definer', 'on', true);
  SELECT * INTO b FROM public.bookings WHERE id = p_id AND link_version = p_version AND status = 'booked' AND ends_at > clock_timestamp()
    AND NOT EXISTS (SELECT FROM public.ministry_closings c WHERE c.tenant_id = bookings.tenant_id) FOR UPDATE;
  IF b.id IS NULL THEN answer := jsonb_build_object('outcome', 'not_available');
  ELSIF p_starts IS NULL THEN
    UPDATE public.bookings SET status = 'cancelled' WHERE id = b.id;
    answer := jsonb_build_object('outcome', 'cancelled');
  ELSE
    IF b.host_user_id IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtext('booking_host'), hashtext(b.host_user_id)); END IF;
    DELETE FROM public.bookings WHERE status = 'held' AND hold_expires_at <= clock_timestamp() AND host_user_id = b.host_user_id;
    BEGIN
      UPDATE public.bookings SET starts_at = p_starts, ends_at = p_starts + make_interval(mins => b.minutes), link_version = b.link_version + 1 WHERE id = b.id;
      answer := jsonb_build_object('outcome', 'moved', 'id', b.id, 'version', b.link_version + 1);
    EXCEPTION WHEN exclusion_violation THEN answer := jsonb_build_object('outcome', 'taken');
    END;
  END IF;
  PERFORM set_config('app.booking_definer', '', true);
  RETURN answer;
END $$;--> statement-breakpoint
-- The mails that are due: each once (a claim older than a quarter of an hour that was never settled is tried again), none for a cancelled meeting but the
-- cancellation itself, none for a closing ministry.
CREATE FUNCTION public.booking_mail_claim(p_limit integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.booking_definer', 'on', true);
  WITH due AS (
    SELECT q.id FROM public.booking_mails q JOIN public.bookings b ON b.id = q.booking_id
    WHERE q.sent_at IS NULL AND q.send_after <= clock_timestamp() AND (q.claimed_at IS NULL OR q.claimed_at < clock_timestamp() - interval '15 minutes')
      AND (b.status = 'booked' OR q.kind = 'cancelled') AND b.ends_at > clock_timestamp()
      AND (q.to_whom = 'member' OR b.email_sealed IS NOT NULL) AND (q.kind = 'cancelled' OR b.host_user_id IS NOT NULL)
      AND NOT EXISTS (SELECT FROM public.ministry_closings c WHERE c.tenant_id = q.tenant_id)
    ORDER BY q.send_after LIMIT least(greatest(p_limit, 0), 100) FOR UPDATE OF q SKIP LOCKED
  ), claimed AS (
    UPDATE public.booking_mails q SET claimed_at = clock_timestamp() FROM due WHERE q.id = due.id RETURNING q.*
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'to', c.to_whom, 'bookingId', c.booking_id, 'version', b.link_version,
      'address', CASE WHEN c.to_whom = 'visitor' THEN b.email_sealed ELSE u.email END)), '[]'::jsonb) INTO result
    FROM claimed c JOIN public.bookings b ON b.id = c.booking_id LEFT JOIN public.users u ON u.id = b.host_user_id;
  PERFORM set_config('app.booking_definer', '', true);
  RETURN result;
END $$;--> statement-breakpoint
CREATE FUNCTION public.booking_mail_settle(p_id uuid, p_sent boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.booking_definer', 'on', true);
  UPDATE public.booking_mails SET sent_at = CASE WHEN p_sent THEN clock_timestamp() END, claimed_at = NULL WHERE id = p_id AND sent_at IS NULL;
  PERFORM set_config('app.booking_definer', '', true);
END $$;--> statement-breakpoint
-- Old things go: the note after p_days, the booking with the name, address and number after p_months, held times that ran out at once.
CREATE FUNCTION public.booking_cleanup(p_days integer, p_months integer) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.booking_definer', 'on', true);
  DELETE FROM public.bookings WHERE (status = 'held' AND hold_expires_at <= clock_timestamp()) OR ends_at < clock_timestamp() - make_interval(months => p_months);
  UPDATE public.bookings SET note = NULL, code_hash = NULL WHERE ends_at < clock_timestamp() - make_interval(days => p_days) AND (note IS NOT NULL OR code_hash IS NOT NULL);
  PERFORM set_config('app.booking_definer', '', true);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.booking_busy_until(), public.booking_queue(), public.booking_member_left(), public.booking_public(text), public.booking_hold(uuid,timestamptz,text,text,text,text,text,text,uuid,integer,text,uuid), public.booking_attempted(uuid,text,uuid,timestamptz), public.booking_release(uuid), public.booking_code_set(uuid,text,text), public.booking_held(uuid), public.booking_confirm(uuid,text,text,text,text,integer), public.booking_read(uuid,integer), public.booking_change(uuid,integer,timestamptz), public.booking_mail_claim(integer), public.booking_mail_settle(uuid,boolean), public.booking_cleanup(integer,integer) FROM PUBLIC, harvest_app;
GRANT EXECUTE ON FUNCTION public.booking_public(text), public.booking_hold(uuid,timestamptz,text,text,text,text,text,text,uuid,integer,text,uuid), public.booking_attempted(uuid,text,uuid,timestamptz), public.booking_release(uuid), public.booking_code_set(uuid,text,text), public.booking_held(uuid), public.booking_confirm(uuid,text,text,text,text,integer), public.booking_read(uuid,integer), public.booking_change(uuid,integer,timestamptz), public.booking_mail_claim(integer), public.booking_mail_settle(uuid,boolean) TO harvest_app;
DO $$ BEGIN IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN GRANT EXECUTE ON FUNCTION public.booking_cleanup(integer,integer) TO harvest_worker; END IF; END $$;--> statement-breakpoint
SELECT public.account_guard_table('public.booking_members', 'user_id');
SELECT public.account_guard_table('public.booking_days_off', 'user_id');
SELECT public.account_guard_table('public.booking_kinds', 'host_user_id');
SELECT public.account_guard_table('public.bookings', 'user_id');--> statement-breakpoint
-- A deleted account: its own bookings go; meetings booked with it wait for an owner.
DO $$ DECLARE definition text; patched text;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $s$PERFORM set_config('app.booking_definer', 'on', true);
  -- A coming meeting is cancelled and emptied, so the member met is told; the rest goes.
  UPDATE public.bookings SET status = 'cancelled', user_id = NULL, name = '', email_sealed = NULL, phone_sealed = NULL, note = NULL, code_hash = NULL, address_hash = ''
    WHERE (user_id = actor OR address_hash = nullif(current_setting('app.booking_account', true), '')) AND status = 'booked' AND ends_at > clock_timestamp();
  DELETE FROM public.bookings WHERE user_id = actor OR address_hash = nullif(current_setting('app.booking_account', true), '');
  UPDATE public.bookings SET host_user_id = NULL WHERE host_user_id = actor;
  DELETE FROM public.booking_members WHERE user_id = actor;
  DELETE FROM public.booking_days_off WHERE user_id = actor;
  DELETE FROM public.booking_kinds WHERE host_user_id = actor;
  PERFORM set_config('app.booking_definer', '', true);
  DELETE FROM public.personal_pins WHERE user_id = actor;$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing booking deletion anchor'; END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
DO $$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.retention_jobs') || ',';
  addition constant text := quote_literal('app.booking_definer') || ',' || quote_literal('app.booking_address') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_get_functiondef(signature::regprocedure);
    IF length(definition) - length(replace(definition,anchor,'')) <> length(anchor) THEN
      RAISE EXCEPTION 'expected one owner scope anchor in %',signature;
    END IF;
    EXECUTE replace(definition,anchor,anchor || addition);
  END LOOP;
END $$;--> statement-breakpoint
-- The account download: what the person booked, and their own settings as a member.
DO $$ DECLARE definition text; patched text; t record;
BEGIN
  FOR t IN SELECT * FROM (VALUES ('booking_members','user_id'), ('booking_days_off','user_id'), ('booking_kinds','host_user_id'), ('bookings','user_id')) v(name, col) LOOP
    EXECUTE format($p$CREATE POLICY export_personal_entry ON public.%I FOR SELECT TO %I USING (current_setting('app.account_export', true) = 'on' AND %I = nullif(current_setting('app.user_id', true), ''))$p$, t.name, current_user, t.col);
  END LOOP;
  EXECUTE format($p$CREATE POLICY export_personal_address ON public.bookings FOR SELECT TO %I USING (current_setting('app.account_export', true) = 'on' AND address_hash = nullif(current_setting('app.booking_address', true), ''))$p$, current_user);
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  -- The fingerprint the server named is opened to the row policy only while this function reads.
  definition := pg_catalog.replace(definition, $a$set_config('app.account_export', 'on', true)$a$, $s$set_config('app.account_export', 'on', true), set_config('app.booking_address', coalesce(current_setting('app.booking_account', true), ''), true)$s$);
  IF definition NOT LIKE '%app.booking_address%' THEN RAISE EXCEPTION 'missing booking export flag anchor'; END IF;
  patched := pg_catalog.replace(definition, $a$SELECT 'personalPins',$a$, $s$SELECT 'meetingsBooked', coalesce(jsonb_agg(jsonb_build_object('meeting', b.kind_name, 'startsAt', b.starts_at, 'endsAt', b.ends_at, 'status', b.status, 'name', b.name, 'note', b.note) ORDER BY b.starts_at), '[]') FROM public.bookings b WHERE b.user_id = actor OR b.address_hash = nullif(current_setting('app.booking_address', true), '')
    UNION ALL SELECT 'meetingSettings', coalesce(jsonb_agg(to_jsonb(m) - 'user_id'), '[]') FROM public.booking_members m WHERE m.user_id = actor
    UNION ALL SELECT 'meetingKinds', coalesce(jsonb_agg(to_jsonb(k) - 'host_user_id'), '[]') FROM public.booking_kinds k WHERE k.host_user_id = actor
    UNION ALL SELECT 'meetingDaysOff', coalesce(jsonb_agg(to_jsonb(d) - 'user_id'), '[]') FROM public.booking_days_off d WHERE d.user_id = actor
    UNION ALL SELECT 'personalPins',$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing booking export anchor'; END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
-- Erasing a person in People: their meetings lose name, address, number and note, and a coming one is cancelled (the member sees that it was).
CREATE FUNCTION public.booking_contact_erased() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.booking_definer', true), '');
BEGIN
  PERFORM set_config('app.booking_definer', 'on', true);
  UPDATE public.bookings SET name = '', email_sealed = NULL, phone_sealed = NULL, note = NULL, address_hash = '', code_hash = NULL,
    status = CASE WHEN ends_at > clock_timestamp() THEN 'cancelled' ELSE status END WHERE tenant_id = OLD.tenant_id AND contact_id = OLD.id;
  PERFORM set_config('app.booking_definer', previous, true);
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.booking_contact_erased() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER booking_contact_erased BEFORE UPDATE OF erased_at ON public.contacts
  FOR EACH ROW WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL) EXECUTE FUNCTION public.booking_contact_erased();--> statement-breakpoint
-- A merge moves the meetings to the kept person, before the other one is erased.
DO $$ DECLARE definition text; patched text;
  anchor constant text := 'UPDATE public.crm_form_responses SET contact_id = p_target WHERE tenant_id = p_tenant AND contact_id = p_source;';
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.merge_contacts_scoped(uuid,uuid,uuid)'::regprocedure);
  patched := pg_catalog.replace(definition, anchor, anchor || $s$
  PERFORM set_config('app.booking_definer', 'on', true);
  UPDATE public.bookings SET contact_id = p_target WHERE tenant_id = p_tenant AND contact_id = p_source;
  PERFORM set_config('app.booking_definer', '', true);$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing booking merge anchor'; END IF;
  EXECUTE patched;
END $$;
