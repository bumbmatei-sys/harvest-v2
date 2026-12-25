-- Volunteer shifts: a cancelled one keeps who was on it, who are told once in the app with the leader's words; an empty one is deleted; a reminder
-- reaches a person once per shift, from staff or the team's leader; a yes that meets a full shift says so. Number provisional.
-- Every role_id below is a volunteer team (volunteer_roles), never a member's role: who may act is still decided inside the patched functions.
ALTER TABLE "volunteer_invitations" ADD COLUMN "missed_slot_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "crm_notifications" DROP CONSTRAINT "crm_notification_kind";--> statement-breakpoint
ALTER TABLE "crm_notifications" DROP CONSTRAINT "crm_notification_due_at";--> statement-breakpoint
ALTER TABLE "volunteer_slots" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "volunteer_slots" ADD COLUMN "cancel_message" text;--> statement-breakpoint
ALTER TABLE "crm_notifications" ADD CONSTRAINT "crm_notification_kind" CHECK ("crm_notifications"."kind" in ('task_assigned', 'task_due', 'task_overdue', 'ownership_transfer', 'volunteer_assigned', 'volunteer_changed', 'volunteer_cancelled', 'volunteer_reminder', 'volunteer_swap_requested', 'serving_accepted', 'serving_declined', 'serving_unavailable'));--> statement-breakpoint
ALTER TABLE "crm_notifications" ADD CONSTRAINT "crm_notification_due_at" CHECK (("crm_notifications"."kind" in ('task_assigned', 'ownership_transfer', 'volunteer_assigned', 'volunteer_changed', 'volunteer_cancelled', 'volunteer_swap_requested', 'serving_accepted', 'serving_declined', 'serving_unavailable')) = ("crm_notifications"."due_at" is null));--> statement-breakpoint
ALTER TABLE "volunteer_slots" ADD CONSTRAINT "volunteer_slot_cancel_message" CHECK ("volunteer_slots"."cancel_message" is null or char_length("volunteer_slots"."cancel_message") <= 500);--> statement-breakpoint
ALTER TABLE "crm_notifications" DROP CONSTRAINT "crm_notification_target";--> statement-breakpoint
ALTER TABLE "crm_notifications" ADD CONSTRAINT "crm_notification_target" CHECK (num_nonnulls("crm_notifications"."task_id", "crm_notifications"."ownership_offer_id", "crm_notifications"."volunteer_slot_id", "crm_notifications"."volunteer_role_id") = 1 and ("crm_notifications"."kind" = 'ownership_transfer') = ("crm_notifications"."ownership_offer_id" is not null) and ("crm_notifications"."kind" in ('volunteer_assigned','volunteer_changed','volunteer_cancelled','volunteer_reminder','volunteer_swap_requested','serving_unavailable')) = ("crm_notifications"."volunteer_slot_id" is not null) and ("crm_notifications"."kind" in ('serving_accepted','serving_declined')) = ("crm_notifications"."volunteer_role_id" is not null));--> statement-breakpoint
ALTER POLICY crm_notifications_insert ON public.crm_notifications WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
  AND kind <> ALL (ARRAY['ownership_transfer','volunteer_assigned','volunteer_changed','volunteer_cancelled','volunteer_reminder','volunteer_swap_requested','serving_accepted','serving_declined','serving_unavailable']));--> statement-breakpoint
ALTER POLICY volunteer_notice_insert ON public.crm_notifications WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
  AND EXISTS (SELECT FROM public.volunteer_roster_grants g WHERE g.backend = pg_backend_pid() AND g.transaction = pg_current_xact_id_if_assigned()::text)
  AND kind = ANY (ARRAY['volunteer_assigned','volunteer_changed','volunteer_cancelled','volunteer_reminder','volunteer_swap_requested','serving_accepted','serving_declined','serving_unavailable']));--> statement-breakpoint
-- The people on a cancelled shift go on seeing it; it takes no one and nothing new (volunteer_slot_active).
ALTER POLICY volunteer_slots_read ON public.volunteer_slots USING (public.volunteer_reader(tenant_id)
  AND (public.volunteer_slot_active(volunteer_slots) OR cancelled_at IS NOT NULL)
  AND EXISTS (SELECT 1 FROM public.volunteer_assignments a WHERE a.tenant_id = volunteer_slots.tenant_id AND a.slot_id = volunteer_slots.id
    AND a.user_id = nullif(current_setting('app.user_id', true), '')));--> statement-breakpoint
-- Exact replacements in the functions as they stand; each anchor must appear exactly once.
DO $$ DECLARE definition text; step record;
BEGIN
  FOR step IN SELECT * FROM (VALUES
    ('public.volunteer_change(uuid,text,uuid,text,uuid,timestamptz)', $a$    IF p_action IN ('swap','decline') THEN
      IF NOT EXISTS$a$, $b$    -- Cancelling keeps the assignments: the people see the shift and the message. A second press changes nothing.
    IF p_action = 'cancel' AND is_staff THEN
      IF slot.cancelled_at IS NULL THEN
        IF slot.ends_at <= clock_timestamp() OR slot.service_id IS NOT NULL OR char_length(coalesce(p_target, '')) > 500 THEN result := '{"outcome":"conflict"}'; EXIT operation; END IF;
        UPDATE public.volunteer_slots SET cancelled_at = clock_timestamp(), cancel_message = nullif(btrim(p_target), '') WHERE tenant_id = p_tenant AND id = slot.id;
        INSERT INTO public.crm_notifications(tenant_id, recipient_user_id, actor_user_id, kind, volunteer_slot_id)
          SELECT p_tenant, a.user_id, actor, 'volunteer_cancelled', slot.id FROM public.volunteer_assignments a
            WHERE a.tenant_id = p_tenant AND a.slot_id = slot.id AND a.user_id IS NOT NULL AND a.user_id <> actor;
        UPDATE public.volunteer_requests SET state = 'cancelled' WHERE tenant_id = p_tenant AND slot_id = slot.id AND state = 'pending';
      END IF;
      EXIT operation;
    END IF;
    -- Deleting is only for a shift nobody is on and nobody has asked about. One that history still points at is cancelled, unseen.
    IF p_action = 'delete' AND is_staff THEN
      IF slot.service_id IS NOT NULL OR EXISTS (SELECT FROM public.volunteer_assignments WHERE tenant_id = p_tenant AND slot_id = slot.id)
        OR EXISTS (SELECT FROM public.volunteer_requests WHERE tenant_id = p_tenant AND slot_id = slot.id AND state = 'pending') THEN
        result := '{"outcome":"conflict"}'; EXIT operation; END IF;
      BEGIN
        DELETE FROM public.volunteer_slots WHERE tenant_id = p_tenant AND id = slot.id;
      EXCEPTION WHEN foreign_key_violation THEN
        UPDATE public.volunteer_slots SET cancelled_at = coalesce(cancelled_at, clock_timestamp()) WHERE tenant_id = p_tenant AND id = slot.id;
      END;
      EXIT operation;
    END IF;
    -- Nothing else is done to a cancelled shift.
    IF slot.cancelled_at IS NOT NULL THEN result := '{"outcome":"conflict"}'; EXIT operation; END IF;
    IF p_action IN ('swap','decline') THEN
      IF NOT EXISTS$b$),
    ('public.volunteer_slot_active(public.volunteer_slots)', $a$SELECT EXISTS (SELECT FROM public.volunteer_roles r$a$, $b$SELECT p_slot.cancelled_at IS NULL AND EXISTS (SELECT FROM public.volunteer_roles r$b$),
    ('public.volunteer_change(uuid,text,uuid,text,uuid,timestamptz)', $a$AND s.starts_at < slot.ends_at AND s.ends_at > slot.starts_at) THEN$a$,
      $b$AND s.starts_at < slot.ends_at AND s.ends_at > slot.starts_at AND s.cancelled_at IS NULL) THEN$b$),
    -- A person can't decline a cancelled shift, and leaving a team keeps it on their list.
    ('public.serving_change(uuid,text,uuid,date)', $a$AND a.slot_id = p_id AND a.user_id = me.id AND s.starts_at > clock_timestamp()) THEN EXIT operation;$a$,
      $b$AND a.slot_id = p_id AND a.user_id = me.id AND s.starts_at > clock_timestamp() AND s.cancelled_at IS NULL) THEN EXIT operation;$b$),
    ('public.serving_change(uuid,text,uuid,date)', $a$AND s.id = a.slot_id AND s.starts_at > clock_timestamp()
          RETURNING a.slot_id LOOP$a$, $b$AND s.id = a.slot_id AND s.starts_at > clock_timestamp() AND s.cancelled_at IS NULL
          RETURNING a.slot_id LOOP$b$),
    ('public.serving_mine_all()', $a$'title', s.title,
          'startsAt'$a$, $b$'title', s.title, 'cancelled', s.cancelled_at IS NOT NULL, 'cancelMessage', s.cancel_message,
          'leads', EXISTS (SELECT 1 FROM public.volunteers l WHERE l.tenant_id = tenant AND l.role_id = r.id AND (l.user_id = me.id OR l.account_id = me.id)
            AND l.leader AND (l.end_date IS NULL OR l.end_date >= s.service_date)),
          'startsAt'$b$),
    ('public.serving_confirm_open(uuid,uuid,timestamptz)', $a$WHERE a.tenant_id = p_tenant AND a.slot_id = p_slot AND a.user_id = actor;$a$,
      $b$WHERE a.tenant_id = p_tenant AND a.slot_id = p_slot AND a.user_id = actor;
  IF EXISTS (SELECT 1 FROM public.volunteer_slots c WHERE c.tenant_id = p_tenant AND c.id = p_slot AND c.cancelled_at IS NOT NULL) THEN
    PERFORM public.serving_exit(previous); RETURN '{"outcome":"missing"}'; END IF;$b$),
    ('public.service_for_volunteer_open(uuid,uuid)', $a$WHERE a.tenant_id = p_tenant AND s.service_id = p_service AND a.user_id = me.id AND s.starts_at > clock_timestamp()),$a$,
      $b$WHERE a.tenant_id = p_tenant AND s.service_id = p_service AND a.user_id = me.id AND s.starts_at > clock_timestamp() AND s.cancelled_at IS NULL),$b$),
    -- A cancellation is always told, and belongs to the volunteers area like the other roster notices.
    ('public.notification_kind_locked(text)', $a$'volunteer_changed',$a$, $b$'volunteer_changed','volunteer_cancelled',$b$),
    ('public.notification_area_gate()', $a$'volunteer_changed','volunteer_reminder'$a$, $b$'volunteer_changed','volunteer_cancelled','volunteer_reminder'$b$)
,
    ('public.volunteer_change(uuid,text,uuid,text,uuid,timestamptz)', $a$IF p_action = 'reminder' AND is_staff AND p_due IS NOT NULL$a$,
      $b$IF p_action = 'reminder' AND (is_staff OR EXISTS (SELECT FROM public.volunteers l WHERE l.tenant_id = p_tenant AND l.role_id = slot.role_id
        AND coalesce(l.user_id, l.account_id) = actor AND l.leader AND (l.end_date IS NULL OR l.end_date >= slot.service_date))) AND p_due IS NOT NULL$b$),
    -- Never twice for the same shift and person, whenever it was sent before.
    ('public.volunteer_change(uuid,text,uuid,text,uuid,timestamptz)', $a$SELECT p_tenant, a.user_id, actor, 'volunteer_reminder', slot.id, p_due FROM public.volunteer_assignments a
        WHERE a.tenant_id = p_tenant AND a.slot_id = slot.id AND a.user_id IS NOT NULL$a$,
      $b$SELECT p_tenant, a.user_id, actor, 'volunteer_reminder', slot.id, p_due FROM public.volunteer_assignments a
        WHERE a.tenant_id = p_tenant AND a.slot_id = slot.id AND a.user_id IS NOT NULL
          AND NOT EXISTS (SELECT FROM public.crm_notifications n WHERE n.tenant_id = p_tenant AND n.volunteer_slot_id = slot.id
            AND n.recipient_user_id = a.user_id AND n.kind = 'volunteer_reminder')$b$),
    ('public.volunteer_change(uuid,text,uuid,text,uuid,timestamptz)', $a$ON CONFLICT (tenant_id,volunteer_slot_id,recipient_user_id,due_at) WHERE kind = 'volunteer_reminder' DO NOTHING;$a$,
      $b$ON CONFLICT (tenant_id,volunteer_slot_id,recipient_user_id,due_at) WHERE kind = 'volunteer_reminder' DO NOTHING;
      result := jsonb_build_object('outcome', 'ok', 'sent', FOUND);$b$),
    -- Someone who serves without a membership is told too, of these two only: on that shift, and not having said no to it.
    ('public.serving_notice_members_only()', $a$THEN RETURN NULL; END IF;$a$, $b$
    AND NOT (NEW.kind IN ('volunteer_cancelled', 'volunteer_reminder')
      AND EXISTS (SELECT 1 FROM public.volunteer_assignments a WHERE a.tenant_id = NEW.tenant_id AND a.slot_id = NEW.volunteer_slot_id AND a.user_id = NEW.recipient_user_id)
      AND NOT EXISTS (SELECT 1 FROM public.volunteer_requests q WHERE q.tenant_id = NEW.tenant_id AND q.slot_id = NEW.volunteer_slot_id
        AND q.user_id = NEW.recipient_user_id AND q.kind = 'decline' AND q.state IN ('pending', 'declined'))) THEN RETURN NULL; END IF;$b$),
    ('public.guard_crm_notification()', $a$IF NOT FOUND THEN RAISE EXCEPTION 'recipient is not a member'; END IF;$a$, $b$IF NOT FOUND AND NOT (NEW.kind IN ('volunteer_cancelled', 'volunteer_reminder')
      AND EXISTS (SELECT 1 FROM public.volunteer_assignments a WHERE a.tenant_id = NEW.tenant_id AND a.slot_id = NEW.volunteer_slot_id AND a.user_id = NEW.recipient_user_id))
      THEN RAISE EXCEPTION 'recipient is not a member'; END IF;$b$),
    -- "Already reminded" is said only when somebody was.
    ('public.volunteer_change(uuid,text,uuid,text,uuid,timestamptz)', $a$result := jsonb_build_object('outcome', 'ok', 'sent', FOUND);$a$,
      $b$result := jsonb_build_object('outcome', 'ok', 'sent', FOUND);
      result := result || jsonb_build_object('already', NOT (result->>'sent')::boolean AND EXISTS (SELECT 1 FROM public.volunteer_assignments a
        JOIN public.crm_notifications n ON n.tenant_id = a.tenant_id AND n.volunteer_slot_id = a.slot_id AND n.recipient_user_id = a.user_id AND n.kind = 'volunteer_reminder'
        WHERE a.tenant_id = p_tenant AND a.slot_id = slot.id));$b$),
    ('public.serving_respond_open(uuid,text,boolean)', $a$got jsonb := '[]';$a$, $b$got jsonb := '[]'; missed uuid[] := '{}';$b$),
    ('public.serving_respond_open(uuid,text,boolean)', $a$got := got || to_jsonb(slot.id);
        END IF;$a$, $b$got := got || to_jsonb(slot.id);
        ELSIF NOT EXISTS (SELECT 1 FROM public.volunteer_assignments a WHERE a.tenant_id = tenant AND a.slot_id = slot.id AND a.user_id = me.id) THEN
          missed := missed || slot.id;
        END IF;$b$),
    ('public.serving_respond_open(uuid,text,boolean)', $a$result := jsonb_build_object('outcome', 'ok', 'tenantId', tenant, 'roleId', invitation.role_id, 'slotIds', got);$a$,
      $b$result := jsonb_build_object('outcome', 'ok', 'tenantId', tenant, 'roleId', invitation.role_id, 'slotIds', got);
      IF cardinality(missed) > 0 THEN
        UPDATE public.volunteer_invitations SET missed_slot_ids = missed WHERE tenant_id = tenant AND id = p_invitation;
        result := result || jsonb_build_object(
          'full', (SELECT jsonb_agg(jsonb_build_object('slotId', s.id, 'title', s.title, 'startsAt', s.starts_at, 'endsAt', s.ends_at) ORDER BY s.starts_at, s.id)
            FROM public.volunteer_slots s WHERE s.tenant_id = tenant AND s.id = ANY(missed)),
          'open', coalesce((SELECT jsonb_agg(jsonb_build_object('slotId', s.id, 'title', s.title, 'startsAt', s.starts_at, 'endsAt', s.ends_at) ORDER BY s.starts_at, s.id)
            FROM (SELECT * FROM public.volunteer_slots x WHERE x.tenant_id = tenant AND x.role_id = invitation.role_id AND x.starts_at > clock_timestamp()
              AND public.volunteer_slot_active(x)
              AND (SELECT count(*) FROM public.volunteer_assignments a WHERE a.tenant_id = tenant AND a.slot_id = x.id) < x.needed
              AND NOT EXISTS (SELECT 1 FROM public.volunteer_assignments a WHERE a.tenant_id = tenant AND a.slot_id = x.id AND a.user_id = me.id)
              ORDER BY x.starts_at, x.id LIMIT 5) s), '[]'::jsonb));
      END IF;$b$)
  ) AS s(fn, anchor, wanted) LOOP
    definition := pg_catalog.pg_get_functiondef(step.fn::regprocedure);
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, step.anchor, '')) <> pg_catalog.length(step.anchor) THEN
      RAISE EXCEPTION 'shift cancel: unexpected body of % near %', step.fn, step.anchor; END IF;
    EXECUTE pg_catalog.replace(definition, step.anchor, step.wanted);
  END LOOP;
END $$;--> statement-breakpoint
-- A person without a membership reads those two notices in their personal notifications: their own, of shifts they are still on.
DO $$ DECLARE own text := $o$tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND recipient_user_id = nullif(current_setting('app.user_id', true), '')
  AND kind IN ('volunteer_cancelled', 'volunteer_reminder') AND EXISTS (SELECT FROM public.volunteer_roster_grants g
    WHERE g.backend = pg_backend_pid() AND g.transaction = pg_current_xact_id_if_assigned()::text)$o$;
BEGIN
  EXECUTE format('CREATE POLICY serving_notice_read ON public.crm_notifications FOR SELECT TO %I USING (%s)', current_user, own);
  EXECUTE format('CREATE POLICY serving_notice_mark ON public.crm_notifications FOR UPDATE TO %I USING (%s) WITH CHECK (%s)', current_user, own, own);
END $$;--> statement-breakpoint
-- The caller's notices across ministries they are not a member of. p_mark marks them read first: the ones in p_ids, or all when it is null.
CREATE FUNCTION public.serving_notices(p_mark boolean, p_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); previous text := current_setting('app.tenant_id', true);
  prior jsonb; me record; tenant uuid; found jsonb; items jsonb := '[]';
BEGIN
  prior := public.blog_scope_clear(); PERFORM public.account_self_reset(); PERFORM set_config('app.user_id', coalesce(actor, ''), true);
  SELECT * INTO me FROM public.serving_me();
  IF me.id IS NOT NULL THEN
    FOR tenant IN SELECT DISTINCT a.tenant_id FROM public.volunteer_assignments a WHERE a.user_id = me.id ORDER BY 1 LOOP
      PERFORM public.serving_enter(tenant, false);
      IF NOT EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = tenant AND m.user_id = me.id) THEN
        IF p_mark THEN
          UPDATE public.crm_notifications n SET read_at = now() WHERE n.tenant_id = tenant AND n.recipient_user_id = me.id AND n.read_at IS NULL
            AND n.kind IN ('volunteer_cancelled', 'volunteer_reminder') AND (p_ids IS NULL OR n.id = ANY(p_ids));
        END IF;
        SELECT coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'tenantId', tenant, 'ministryName', w.name, 'kind', x.kind, 'title', s.title,
            'createdAt', x.created_at, 'readAt', x.read_at)), '[]') INTO found
          FROM (SELECT * FROM public.crm_notifications n WHERE n.tenant_id = tenant AND n.recipient_user_id = me.id
              AND n.kind IN ('volunteer_cancelled', 'volunteer_reminder') ORDER BY n.created_at DESC LIMIT 20) x
          JOIN public.volunteer_assignments a ON a.tenant_id = x.tenant_id AND a.slot_id = x.volunteer_slot_id AND a.user_id = me.id
          JOIN public.volunteer_slots s ON s.tenant_id = a.tenant_id AND s.id = a.slot_id
          JOIN public.workspaces w ON w.tenant_id = x.tenant_id
          WHERE x.kind <> 'volunteer_reminder' OR s.cancelled_at IS NULL;
        items := items || found;
      END IF;
      PERFORM public.serving_exit(previous);
    END LOOP;
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN items;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.serving_notices(boolean, uuid[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.serving_notices(boolean, uuid[]) TO harvest_app;
