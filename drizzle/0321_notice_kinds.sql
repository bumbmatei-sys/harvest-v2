-- Notifications (founder's desktop/phone list, 23 Dec 2026). The roster events that told nobody now write a notice, in the database, where every path
-- to them passes: an invitation to serve accepted or not accepted (to who sent it) and "I can't serve" (to the people who manage volunteers). A shift
-- change already writes volunteer_changed. Rows go with the account (crm_notifications is already guarded and emptied by account_delete).
ALTER TABLE "crm_notifications" ADD COLUMN "volunteer_role_id" uuid;--> statement-breakpoint
ALTER TABLE "crm_notifications" ADD CONSTRAINT "crm_notifications_tenant_id_volunteer_role_id_volunteer_roles_tenant_id_id_fk" FOREIGN KEY ("tenant_id","volunteer_role_id") REFERENCES "public"."volunteer_roles"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_notifications" DROP CONSTRAINT "crm_notification_target";--> statement-breakpoint
ALTER TABLE "crm_notifications" DROP CONSTRAINT "crm_notification_kind";--> statement-breakpoint
ALTER TABLE "crm_notifications" DROP CONSTRAINT "crm_notification_due_at";--> statement-breakpoint
ALTER TABLE "crm_notifications" ADD CONSTRAINT "crm_notification_target" CHECK (num_nonnulls("crm_notifications"."task_id", "crm_notifications"."ownership_offer_id", "crm_notifications"."volunteer_slot_id", "crm_notifications"."volunteer_role_id") = 1 and ("crm_notifications"."kind" = 'ownership_transfer') = ("crm_notifications"."ownership_offer_id" is not null) and ("crm_notifications"."kind" in ('volunteer_assigned','volunteer_changed','volunteer_reminder','volunteer_swap_requested','serving_unavailable')) = ("crm_notifications"."volunteer_slot_id" is not null) and ("crm_notifications"."kind" in ('serving_accepted','serving_declined')) = ("crm_notifications"."volunteer_role_id" is not null));--> statement-breakpoint
ALTER TABLE "crm_notifications" ADD CONSTRAINT "crm_notification_kind" CHECK ("crm_notifications"."kind" in ('task_assigned', 'task_due', 'task_overdue', 'ownership_transfer', 'volunteer_assigned', 'volunteer_changed', 'volunteer_reminder', 'volunteer_swap_requested', 'serving_accepted', 'serving_declined', 'serving_unavailable'));--> statement-breakpoint
ALTER TABLE "crm_notifications" ADD CONSTRAINT "crm_notification_due_at" CHECK (("crm_notifications"."kind" in ('task_assigned', 'ownership_transfer', 'volunteer_assigned', 'volunteer_changed', 'volunteer_swap_requested', 'serving_accepted', 'serving_declined', 'serving_unavailable')) = ("crm_notifications"."due_at" is null));--> statement-breakpoint
ALTER POLICY crm_notifications_insert ON public.crm_notifications
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND kind NOT IN ('ownership_transfer', 'volunteer_assigned', 'volunteer_changed', 'volunteer_reminder', 'volunteer_swap_requested', 'serving_accepted', 'serving_declined', 'serving_unavailable'));--> statement-breakpoint
-- The roster's definer may write the new kinds, inside its own transaction grant as before.
DO $$ DECLARE original text; patched text;
BEGIN
  SELECT pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid) INTO original FROM pg_catalog.pg_policy p
    WHERE p.polrelid = 'public.crm_notifications'::regclass AND p.polname = 'volunteer_notice_insert';
  patched := pg_catalog.replace(original, '''volunteer_swap_requested''::text', '''volunteer_swap_requested''::text, ''serving_accepted''::text, ''serving_declined''::text, ''serving_unavailable''::text');
  IF original IS NULL OR patched = original THEN RAISE EXCEPTION 'missing volunteer notice policy kinds'; END IF;
  EXECUTE 'ALTER POLICY volunteer_notice_insert ON public.crm_notifications WITH CHECK (' || patched || ')';
  original := pg_catalog.pg_get_functiondef('public.notification_area_gate()'::regprocedure);
  patched := pg_catalog.replace(original, '''volunteer_swap_requested'') THEN ''volunteers''', '''volunteer_swap_requested'',''serving_accepted'',''serving_declined'',''serving_unavailable'') THEN ''volunteers''');
  IF patched = original THEN RAISE EXCEPTION 'missing volunteers area kinds'; END IF;
  EXECUTE patched;
  -- The team-wide rows are written by the definer only, like the shift rows.
  original := pg_catalog.pg_get_functiondef('public.volunteer_notice_guard()'::regprocedure);
  patched := pg_catalog.replace(original, 'ELSIF NEW.volunteer_slot_id IS NOT NULL THEN', 'ELSIF NEW.volunteer_slot_id IS NOT NULL OR NEW.volunteer_role_id IS NOT NULL THEN');
  IF patched = original THEN RAISE EXCEPTION 'missing volunteer notice guard anchor'; END IF;
  EXECUTE patched;
  -- A notice is written by the person who acted. "Not accepted" alone names nobody, so it carries no actor.
  original := pg_catalog.pg_get_functiondef('public.guard_crm_notification()'::regprocedure);
  patched := pg_catalog.replace(original, 'IF NEW.actor_user_id IS DISTINCT FROM', 'IF NOT (NEW.kind = ''serving_declined'' AND NEW.actor_user_id IS NULL) AND NEW.actor_user_id IS DISTINCT FROM');
  IF patched = original THEN RAISE EXCEPTION 'missing notification provenance anchor'; END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
-- An answered invitation: who sent it is told, while still a member here. "Not accepted" names nobody, as the invitations list does.
CREATE FUNCTION public.serving_invitation_notice() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE kind text := CASE NEW.status WHEN 'accepted' THEN 'serving_accepted' ELSE 'serving_declined' END;
  answered text := CASE NEW.status WHEN 'accepted' THEN NEW.accepted_by END;
BEGIN
  IF NEW.created_by IS DISTINCT FROM answered
    AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = NEW.tenant_id AND m.user_id = NEW.created_by) THEN
    INSERT INTO public.crm_notifications (tenant_id, recipient_user_id, actor_user_id, kind, volunteer_role_id)
      VALUES (NEW.tenant_id, NEW.created_by, answered, kind, NEW.role_id);
  END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER serving_invitation_notice AFTER UPDATE OF status ON public.volunteer_invitations
  FOR EACH ROW WHEN (OLD.status = 'pending' AND NEW.status IN ('accepted', 'declined')) EXECUTE FUNCTION public.serving_invitation_notice();--> statement-breakpoint
-- "I can't serve", from the person's own page or the roster: the people who manage volunteers are told.
CREATE FUNCTION public.serving_unavailable_notice() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO public.crm_notifications (tenant_id, recipient_user_id, actor_user_id, kind, volunteer_slot_id)
    SELECT NEW.tenant_id, m.user_id, NEW.user_id, 'serving_unavailable', NEW.slot_id FROM public.workspace_members m
      WHERE m.tenant_id = NEW.tenant_id AND m.user_id <> NEW.user_id AND public.access_role(m.tenant_id, m.user_id, 'volunteers', m.role_id) IN ('owner', 'admin');
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER serving_unavailable_notice AFTER INSERT ON public.volunteer_requests
  FOR EACH ROW WHEN (NEW.kind = 'decline' AND NEW.state = 'pending') EXECUTE FUNCTION public.serving_unavailable_notice();--> statement-breakpoint
REVOKE ALL ON FUNCTION public.serving_invitation_notice(), public.serving_unavailable_notice() FROM PUBLIC;
