-- Service planning part B (U03-15). A service with a team is archived, not deleted: its shifts, their notices and requests point at it.
-- Who may plan is asked through public.volunteer_role, which asks public.access_role for the volunteers area (owners, admins, a collaborator with Volunteers = manage);
-- role_id below is a volunteer team, not a member's role.
-- Sharing copies what the team may see into rows of its own (no person's id: names are read when shown), so later edits stay drafts until shared again.
ALTER TABLE "services" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "shared_title" text;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "shared_starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "shared_arrive_minutes" integer;--> statement-breakpoint
CREATE TABLE "service_shared_parts" (
	"tenant_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"minutes" integer NOT NULL,
	"who" text DEFAULT '' NOT NULL,
	"role_id" uuid,
	"song_key" text,
	"note" text DEFAULT '' NOT NULL,
	CONSTRAINT "service_shared_parts_tenant_id_service_id_position_pk" PRIMARY KEY("tenant_id","service_id","position")
);--> statement-breakpoint
ALTER TABLE "service_shared_parts" ADD CONSTRAINT "service_shared_parts_tenant_id_service_id_services_tenant_id_id_fk" FOREIGN KEY ("tenant_id","service_id") REFERENCES "public"."services"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_shared_parts" ADD CONSTRAINT "service_shared_parts_tenant_id_role_id_volunteer_roles_tenant_id_id_fk" FOREIGN KEY ("tenant_id","role_id") REFERENCES "public"."volunteer_roles"("tenant_id","id") ON DELETE SET NULL ("role_id");--> statement-breakpoint
-- Set when a shift moves. Same day: "I'll be there" stands and reads "Time changed". Another day: the answer is cleared and reads "New date".
ALTER TABLE "volunteer_assignments" ADD COLUMN "answer_outdated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE public.service_shared_parts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.service_shared_parts FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.service_shared_parts FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT ON public.service_shared_parts TO harvest_app;--> statement-breakpoint
CREATE POLICY service_planners ON public.service_shared_parts TO harvest_app USING (public.volunteer_role(tenant_id) IN ('owner','admin'));--> statement-breakpoint
-- The functions below read and write as their owner, only inside the roster's transaction grant.
DO $$
DECLARE tbl text; scope constant text := 'tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid
  AND EXISTS (SELECT FROM public.volunteer_roster_grants g WHERE g.backend = pg_backend_pid() AND g.transaction = pg_current_xact_id_if_assigned()::text)';
BEGIN
  FOREACH tbl IN ARRAY ARRAY['services','service_parts','service_shared_parts'] LOOP
    EXECUTE format('CREATE POLICY volunteer_scoped_definer ON public.%I TO %I USING (%s) WITH CHECK (%s)', tbl, current_user, scope, scope);
  END LOOP;
END $$;--> statement-breakpoint
CREATE FUNCTION public.volunteer_answer_outdated() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := current_setting('app.tenant_id', true); held boolean;
BEGIN
  held := EXISTS (SELECT FROM public.volunteer_roster_grants g WHERE g.backend = pg_backend_pid() AND g.transaction = pg_current_xact_id_if_assigned()::text);
  IF NOT held THEN PERFORM public.serving_enter(NEW.tenant_id, false); END IF;
  -- A yes for Sunday is not a yes for Saturday, and neither is a no; a new time on the same day keeps the answer.
  IF NEW.service_date IS DISTINCT FROM OLD.service_date THEN
    UPDATE public.volunteer_assignments a SET confirmed_at = NULL, answer_outdated_at = clock_timestamp()
      WHERE a.tenant_id = NEW.tenant_id AND a.slot_id = NEW.id AND (a.confirmed_at IS NOT NULL OR a.answer_outdated_at IS NOT NULL
        OR (NEW.service_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.volunteer_requests q WHERE q.tenant_id = a.tenant_id AND q.slot_id = a.slot_id AND q.user_id = a.user_id
          AND q.kind = 'decline' AND q.state = 'pending')));
    IF NEW.service_id IS NOT NULL THEN
      UPDATE public.volunteer_requests SET state = 'cancelled' WHERE tenant_id = NEW.tenant_id AND slot_id = NEW.id AND kind = 'decline' AND state = 'pending';
    END IF;
  ELSE
    UPDATE public.volunteer_assignments SET answer_outdated_at = clock_timestamp() WHERE tenant_id = NEW.tenant_id AND slot_id = NEW.id AND confirmed_at IS NOT NULL;
  END IF;
  IF NOT held THEN PERFORM public.serving_exit(previous); END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.volunteer_answer_outdated() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER volunteer_answer_outdated AFTER UPDATE OF starts_at, service_date ON public.volunteer_slots FOR EACH ROW
  WHEN (OLD.starts_at IS DISTINCT FROM NEW.starts_at OR OLD.service_date IS DISTINCT FROM NEW.service_date) EXECUTE FUNCTION public.volunteer_answer_outdated();--> statement-breakpoint
-- "I can't" and "I'll be there" never both stand, whichever screen asked.
CREATE FUNCTION public.volunteer_answer_declined() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := current_setting('app.tenant_id', true); held boolean;
BEGIN
  held := EXISTS (SELECT FROM public.volunteer_roster_grants g WHERE g.backend = pg_backend_pid() AND g.transaction = pg_current_xact_id_if_assigned()::text);
  IF NOT held THEN PERFORM public.serving_enter(NEW.tenant_id, false); END IF;
  UPDATE public.volunteer_assignments SET confirmed_at = NULL, answer_outdated_at = NULL WHERE tenant_id = NEW.tenant_id AND slot_id = NEW.slot_id AND user_id = NEW.user_id;
  IF NOT held THEN PERFORM public.serving_exit(previous); END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.volunteer_answer_declined() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER volunteer_answer_declined AFTER INSERT ON public.volunteer_requests FOR EACH ROW WHEN (NEW.kind = 'decline' AND NEW.state = 'pending')
  EXECUTE FUNCTION public.volunteer_answer_declined();--> statement-breakpoint
-- A person's own answer goes through serving_change, never a grant on the table.
DO $$
DECLARE definition text; patched text;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.serving_change(uuid,text,uuid,date)'::regprocedure);
  patched := pg_catalog.replace(definition, $a$p_action IN ('leave', 'decline', 'withdraw', 'away', 'available')$a$, $b$p_action IN ('leave', 'confirm', 'decline', 'withdraw', 'away', 'available')$b$);
  patched := pg_catalog.replace(patched, $a$ELSIF p_action IN ('decline', 'withdraw') THEN$a$, $b$ELSIF p_action = 'confirm' THEN
        UPDATE public.volunteer_assignments a SET confirmed_at = clock_timestamp(), answer_outdated_at = NULL FROM public.volunteer_slots s
          WHERE a.tenant_id = p_tenant AND a.slot_id = p_id AND a.user_id = me.id AND s.tenant_id = a.tenant_id AND s.id = a.slot_id AND s.starts_at > clock_timestamp();
        IF NOT FOUND THEN EXIT operation; END IF;
        UPDATE public.volunteer_requests SET state = 'cancelled' WHERE tenant_id = p_tenant AND slot_id = p_id AND user_id = me.id AND state = 'pending';
        result := '{"outcome":"ok"}';
      ELSIF p_action IN ('decline', 'withdraw') THEN$b$);
  IF definition = patched OR pg_catalog.strpos(patched, $c$p_action = 'confirm'$c$) = 0 OR pg_catalog.strpos(patched, $c$'leave', 'confirm'$c$) = 0 THEN RAISE EXCEPTION 'service planning: unexpected serving_change'; END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.serving_mine()'::regprocedure);
  patched := pg_catalog.replace(definition, $a$'declineRequested', EXISTS ($a$, $b$'confirmed', a.confirmed_at IS NOT NULL, 'timeChanged', a.confirmed_at IS NOT NULL AND a.answer_outdated_at IS NOT NULL, 'newDate', a.confirmed_at IS NULL AND a.answer_outdated_at IS NOT NULL,
          'serviceId', (SELECT x.id FROM public.services x WHERE x.tenant_id = tenant AND x.id = s.service_id AND x.shared_at IS NOT NULL AND x.archived_at IS NULL),
          'declineRequested', EXISTS ($b$);
  IF definition = patched THEN RAISE EXCEPTION 'service planning: unexpected serving_mine'; END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
-- Share with the team: the version on the planner's screen becomes what the team sees, and each member on the team is told once.
-- Someone serving by account gets no notice row (roster notices are for members): they are named back so the screen can say so.
CREATE FUNCTION public.service_share(p_tenant uuid, p_service uuid, p_version integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); previous text := current_setting('app.tenant_id', true);
  current public.services; person record; told integer := 0; quiet jsonb := '[]'; sent integer; result jsonb := '{"outcome":"missing"}';
BEGIN
  IF actor IS NULL OR p_tenant IS NULL THEN RETURN result; END IF;
  PERFORM public.serving_enter(p_tenant, true);
  <<operation>>
  BEGIN
    IF public.volunteer_role(p_tenant) IS DISTINCT FROM 'owner' AND public.volunteer_role(p_tenant) IS DISTINCT FROM 'admin' THEN result := '{"outcome":"denied"}'; EXIT operation; END IF;
    SELECT * INTO current FROM public.services s WHERE s.tenant_id = p_tenant AND s.id = p_service AND s.archived_at IS NULL FOR UPDATE;
    IF current.id IS NULL THEN EXIT operation; END IF;
    IF current.version IS DISTINCT FROM p_version THEN result := '{"outcome":"conflict"}'; EXIT operation; END IF;
    -- A second press, or another device: what the team sees is this version already, and nobody is told again.
    IF current.shared_version = p_version THEN result := '{"outcome":"ok","notified":0,"others":[]}'; EXIT operation; END IF;
    DELETE FROM public.service_shared_parts WHERE tenant_id = p_tenant AND service_id = p_service;
    INSERT INTO public.service_shared_parts (tenant_id, service_id, position, kind, title, minutes, who, role_id, song_key, note)
      SELECT p.tenant_id, p.service_id, p.position, p.kind, p.title, p.minutes, p.who, p.role_id, p.song_key, CASE WHEN p.note_shared THEN p.note ELSE '' END
      FROM public.service_parts p WHERE p.tenant_id = p_tenant AND p.service_id = p_service;
    UPDATE public.services SET shared_at = clock_timestamp(), shared_version = current.version, shared_title = current.title,
      shared_starts_at = current.starts_at, shared_arrive_minutes = current.arrive_minutes WHERE tenant_id = p_tenant AND id = p_service;
    FOR person IN SELECT coalesce(a.user_id, v.account_id) AS account, (array_agg(a.slot_id ORDER BY a.slot_id))[1] AS slot
      FROM public.volunteer_assignments a JOIN public.volunteer_slots s ON s.tenant_id = a.tenant_id AND s.id = a.slot_id
      LEFT JOIN public.volunteers v ON v.tenant_id = a.tenant_id AND v.id = a.volunteer_id
      WHERE a.tenant_id = p_tenant AND s.service_id = p_service AND coalesce(a.user_id, v.account_id) IS NOT NULL AND coalesce(a.user_id, v.account_id) <> actor
      GROUP BY 1 LOOP
      INSERT INTO public.crm_notifications (tenant_id, recipient_user_id, actor_user_id, kind, volunteer_slot_id)
        VALUES (p_tenant, person.account, actor, 'volunteer_changed', person.slot);
      GET DIAGNOSTICS sent = ROW_COUNT;
      IF sent > 0 THEN told := told + 1;
      ELSE quiet := quiet || coalesce((SELECT to_jsonb(u.name) FROM public.users u WHERE u.id = person.account AND u.name <> ''), '[]'::jsonb);
      END IF;
    END LOOP;
    INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id) VALUES (p_tenant, actor, 'service.share', p_service::text);
    result := jsonb_build_object('outcome', 'ok', 'notified', told, 'others', quiet);
  END;
  PERFORM public.serving_exit(previous);
  RETURN result;
END $$;--> statement-breakpoint
-- What one person on a service's team sees: the shared copy, their own teams, and who else serves in it by name. Someone with no account is counted
-- under their team, never named; never a phone, an address, a reason, or anything from a draft. It needs a current tie, as Serving does.
CREATE FUNCTION public.service_for_volunteer(p_tenant uuid, p_service uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); previous text := current_setting('app.tenant_id', true);
  prior jsonb; me record; today date; member boolean; current public.services; mine uuid[]; result jsonb := NULL;
BEGIN
  prior := public.blog_scope_clear(); PERFORM public.account_self_reset(); PERFORM set_config('app.user_id', coalesce(actor, ''), true);
  SELECT * INTO me FROM public.serving_me();
  IF me.id IS NOT NULL AND p_tenant IS NOT NULL THEN
    PERFORM public.serving_enter(p_tenant, false);
    <<operation>>
    BEGIN
      today := public.serving_today(p_tenant);
      member := EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = me.id);
      SELECT * INTO current FROM public.services x WHERE x.tenant_id = p_tenant AND x.id = p_service AND x.shared_at IS NOT NULL AND x.archived_at IS NULL;
      IF current.id IS NULL THEN EXIT operation; END IF;
      SELECT array_agg(DISTINCT a.role_id) INTO mine FROM public.volunteer_assignments a
        JOIN public.volunteer_slots s ON s.tenant_id = a.tenant_id AND s.id = a.slot_id
        WHERE a.tenant_id = p_tenant AND s.service_id = p_service AND a.user_id = me.id
          AND (member OR EXISTS (SELECT 1 FROM public.volunteers v WHERE v.tenant_id = p_tenant AND v.role_id = a.role_id AND (v.user_id = me.id OR v.account_id = me.id)
            AND (v.end_date IS NULL OR (v.end_date >= today AND v.end_date >= v.start_date))));
      IF mine IS NULL THEN EXIT operation; END IF;
      result := jsonb_build_object('title', current.shared_title, 'startsAt', current.shared_starts_at, 'arriveMinutes', current.shared_arrive_minutes,
        'timeZone', (SELECT w.time_zone FROM public.workspaces w WHERE w.tenant_id = p_tenant),
        'parts', (SELECT coalesce(jsonb_agg(jsonb_build_object('kind', p.kind, 'title', p.title, 'minutes', p.minutes, 'who', p.who, 'songKey', p.song_key, 'note', p.note,
            'mine', coalesce(p.role_id = ANY(mine), false)) ORDER BY p.position), '[]') FROM public.service_shared_parts p WHERE p.tenant_id = p_tenant AND p.service_id = p_service),
        'shifts', (SELECT coalesce(jsonb_agg(jsonb_build_object('slotId', s.id, 'startsAt', s.starts_at, 'confirmed', a.confirmed_at IS NOT NULL,
            'timeChanged', a.confirmed_at IS NOT NULL AND a.answer_outdated_at IS NOT NULL, 'newDate', a.confirmed_at IS NULL AND a.answer_outdated_at IS NOT NULL,
            'declineRequested', EXISTS (SELECT 1 FROM public.volunteer_requests q WHERE q.tenant_id = p_tenant AND q.slot_id = s.id AND q.user_id = me.id AND q.state = 'pending')) ORDER BY s.id), '[]')
          FROM public.volunteer_assignments a JOIN public.volunteer_slots s ON s.tenant_id = a.tenant_id AND s.id = a.slot_id
          WHERE a.tenant_id = p_tenant AND s.service_id = p_service AND a.user_id = me.id AND s.starts_at > clock_timestamp()),
        'teams', (SELECT coalesce(jsonb_agg(jsonb_build_object('team', t.name, 'mine', t.id = ANY(mine), 'names', t.names, 'count', t.total) ORDER BY t.name), '[]') FROM (
          SELECT r.id, r.name, coalesce(jsonb_agg(u.name ORDER BY u.name) FILTER (WHERE u.name <> ''), '[]') AS names, count(*) AS total
          FROM public.volunteer_roles r
          JOIN public.volunteer_slots s ON s.tenant_id = r.tenant_id AND s.role_id = r.id AND s.service_id = p_service
          JOIN public.volunteer_assignments a ON a.tenant_id = s.tenant_id AND a.slot_id = s.id
          LEFT JOIN public.volunteers v ON v.tenant_id = a.tenant_id AND v.id = a.volunteer_id
          LEFT JOIN public.users u ON u.id = coalesce(a.user_id, v.account_id) AND u.email NOT LIKE 'deleted-%@deleted.invalid'
          WHERE r.tenant_id = p_tenant AND coalesce(a.user_id, v.account_id) IS DISTINCT FROM me.id
          GROUP BY r.id, r.name) t));
    END;
    PERFORM public.serving_exit(previous);
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.service_share(uuid, uuid, integer), public.service_for_volunteer(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.service_share(uuid, uuid, integer), public.service_for_volunteer(uuid, uuid) TO harvest_app;--> statement-breakpoint
-- A deleted service had nobody on it (the app refuses otherwise), but its empty shifts keep their old notices, so they stay stored and are no longer listed.
CREATE FUNCTION public.service_gone(p_tenant uuid, p_service uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.services x WHERE p_tenant = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND x.tenant_id = p_tenant AND x.id = p_service AND x.archived_at IS NOT NULL)
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.service_gone(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.service_gone(uuid, uuid) TO harvest_app;--> statement-breakpoint
DO $$ BEGIN
  EXECUTE format('CREATE POLICY service_gone ON public.services FOR SELECT TO %I USING (archived_at IS NOT NULL AND tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', current_user);
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.volunteer_slot_active(p_slot public.volunteer_slots) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM public.volunteer_roles r
    WHERE r.tenant_id = p_slot.tenant_id AND r.id = p_slot.role_id AND NOT r.archived)
    AND (p_slot.service_id IS NULL OR NOT public.service_gone(p_slot.tenant_id, p_slot.service_id))
$$;--> statement-breakpoint
-- An invitation made before a service was deleted still names its shifts: they are neither shown nor taken when the person accepts the team.
DO $$
DECLARE definition text; patched text;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.serving_mine()'::regprocedure);
  patched := pg_catalog.replace(definition, $a$s.role_id = n.role_id AND s.starts_at > now() AND EXISTS ($a$, $b$s.role_id = n.role_id AND s.starts_at > now() AND public.volunteer_slot_active(s) AND EXISTS ($b$);
  IF definition = patched THEN RAISE EXCEPTION 'service planning: unexpected serving_mine'; END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.serving_respond(uuid,text,boolean)'::regprocedure);
  patched := pg_catalog.replace(definition, $a$AND s.starts_at > clock_timestamp() ORDER BY s.starts_at, s.id LOOP$a$, $b$AND s.starts_at > clock_timestamp() AND public.volunteer_slot_active(s) ORDER BY s.starts_at, s.id LOOP$b$);
  IF definition = patched THEN RAISE EXCEPTION 'service planning: unexpected serving_respond'; END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
-- "I'll be there" carries the start the person saw: a phone still showing Sunday never says yes to Saturday. Only their own shift says that it moved.
CREATE FUNCTION public.serving_confirm(p_tenant uuid, p_slot uuid, p_seen timestamptz) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); previous text := current_setting('app.tenant_id', true); starts timestamptz;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL THEN RETURN '{"outcome":"missing"}'; END IF;
  PERFORM public.serving_enter(p_tenant, true);
  SELECT s.starts_at INTO starts FROM public.volunteer_assignments a JOIN public.volunteer_slots s ON s.tenant_id = a.tenant_id AND s.id = a.slot_id
    WHERE a.tenant_id = p_tenant AND a.slot_id = p_slot AND a.user_id = actor;
  PERFORM public.serving_exit(previous);
  IF starts IS NOT NULL AND starts IS DISTINCT FROM p_seen THEN RETURN '{"outcome":"moved"}'; END IF;
  RETURN public.serving_change(p_tenant, 'confirm', p_slot, NULL);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.serving_confirm(uuid, uuid, timestamptz) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.serving_confirm(uuid, uuid, timestamptz) TO harvest_app;
