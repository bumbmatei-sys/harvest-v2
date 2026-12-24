-- A cancelled volunteer shift keeps who was on it; they are told in the app, by the database, with the leader's words on the shift. Number provisional.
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
        UPDATE public.volunteer_requests SET state = 'cancelled' WHERE tenant_id = p_tenant AND slot_id = slot.id AND state = 'pending';
        INSERT INTO public.crm_notifications(tenant_id, recipient_user_id, actor_user_id, kind, volunteer_slot_id)
          SELECT p_tenant, a.user_id, actor, 'volunteer_cancelled', slot.id FROM public.volunteer_assignments a
            WHERE a.tenant_id = p_tenant AND a.slot_id = slot.id AND a.user_id IS NOT NULL AND a.user_id <> actor;
      END IF;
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
    ('public.serving_mine()', $a$'title', s.title,
          'startsAt'$a$, $b$'title', s.title, 'cancelled', s.cancelled_at IS NOT NULL, 'cancelMessage', s.cancel_message,
          'startsAt'$b$),
    ('public.serving_confirm(uuid,uuid,timestamptz)', $a$WHERE a.tenant_id = p_tenant AND a.slot_id = p_slot AND a.user_id = actor;$a$,
      $b$WHERE a.tenant_id = p_tenant AND a.slot_id = p_slot AND a.user_id = actor;
  IF EXISTS (SELECT 1 FROM public.volunteer_slots c WHERE c.tenant_id = p_tenant AND c.id = p_slot AND c.cancelled_at IS NOT NULL) THEN
    PERFORM public.serving_exit(previous); RETURN '{"outcome":"missing"}'; END IF;$b$),
    ('public.service_for_volunteer(uuid,uuid)', $a$WHERE a.tenant_id = p_tenant AND s.service_id = p_service AND a.user_id = me.id AND s.starts_at > clock_timestamp()),$a$,
      $b$WHERE a.tenant_id = p_tenant AND s.service_id = p_service AND a.user_id = me.id AND s.starts_at > clock_timestamp() AND s.cancelled_at IS NULL),$b$),
    -- A cancellation is always told, and belongs to the volunteers area like the other roster notices.
    ('public.notification_kind_locked(text)', $a$'volunteer_changed',$a$, $b$'volunteer_changed','volunteer_cancelled',$b$),
    ('public.notification_area_gate()', $a$'volunteer_changed','volunteer_reminder'$a$, $b$'volunteer_changed','volunteer_cancelled','volunteer_reminder'$b$)
  ) AS s(fn, anchor, wanted) LOOP
    definition := pg_catalog.pg_get_functiondef(step.fn::regprocedure);
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, step.anchor, '')) <> pg_catalog.length(step.anchor) THEN
      RAISE EXCEPTION 'shift cancel: unexpected body of % near %', step.fn, step.anchor; END IF;
    EXECUTE pg_catalog.replace(definition, step.anchor, step.wanted);
  END LOOP;
END $$;
