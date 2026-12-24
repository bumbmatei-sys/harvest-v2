ALTER TABLE "campaign_report_money" ADD COLUMN "pledged_cents" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
-- WF-08: how many registered for and attended the events of a project, for those who run events. Counts only, never names. NULL for anyone else.
CREATE FUNCTION public.campaign_report_attendance(p_tenant uuid, p_campaign uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb; previous text := coalesce(current_setting('app.events_tenant', true), '');
BEGIN
  IF p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid OR NOT EXISTS (SELECT FROM public.workspace_members m
    WHERE m.tenant_id = p_tenant AND m.user_id = actor AND public.access_role(m.tenant_id, m.user_id, 'events', m.role_id) IN ('owner', 'admin')) THEN
    RETURN NULL;
  END IF;
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  SELECT jsonb_build_object('registrations', count(*) FILTER (WHERE r.state = 'going'),
      'attendance', count(*) FILTER (WHERE r.checked_in_at IS NOT NULL)) INTO result
    FROM public.campaign_event_links l JOIN public.event_rsvps r ON r.tenant_id = l.tenant_id AND r.event_id = l.event_id
    WHERE l.tenant_id = p_tenant AND l.campaign_id = p_campaign;
  PERFORM set_config('app.events_tenant', previous, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.campaign_report_attendance(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.campaign_report_attendance(uuid, uuid) TO harvest_app;
--> statement-breakpoint
ALTER TABLE "volunteer_invitations" ADD COLUMN "repeat_key" text;--> statement-breakpoint
-- After a minister says no, the same ministry may ask them again only after 30 days.
CREATE OR REPLACE FUNCTION public.inquiry_invite(p_tenant uuid, p_minister uuid, p_input jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); church_name text; outcome text := 'missing'; target record;
BEGIN
  IF actor IS NULL OR NOT public.account_lock_present(actor) THEN RETURN outcome; END IF;
  church_name := public.inquiry_church_actor(p_tenant);
  IF church_name IS NOT NULL AND public.minister_card(p_minister, true) IS NOT NULL THEN
    -- One decision at a time for one church, so the daily limit cannot be raced past.
    PERFORM pg_advisory_xact_lock(hashtextextended('inquiry:' || p_tenant::text, 0));
    SELECT m.user_id, m.availability INTO target FROM public.minister_profiles m WHERE m.id = p_minister;
    IF target.availability = 'not_accepting' OR EXISTS (SELECT FROM public.inquiry_blocks b WHERE b.blocker_user_id = target.user_id AND b.blocked_tenant_id = p_tenant) THEN
      outcome := 'unavailable';
    ELSIF EXISTS (SELECT FROM public.inquiries i WHERE i.sender_tenant_id = p_tenant AND i.minister_id = p_minister AND public.inquiry_status(i.status, i.created_at) = 'sent') THEN
      outcome := 'pending';
    ELSIF EXISTS (SELECT FROM public.inquiries i WHERE i.sender_tenant_id = p_tenant AND i.minister_id = p_minister AND i.status = 'declined' AND (date_trunc('day', (i.answered_at + interval '30 days') AT TIME ZONE 'UTC') + interval '1 day') AT TIME ZONE 'UTC' > now()) THEN
      outcome := 'wait';
    ELSIF (SELECT count(*) FROM public.inquiries i WHERE i.sender_tenant_id = p_tenant AND i.created_at > now() - interval '1 day') >= 10 THEN
      outcome := 'limited';
    ELSE
      -- One that had no answer is closed for good, so a new one can be open.
      UPDATE public.inquiries SET status = 'expired' WHERE sender_tenant_id = p_tenant AND minister_id = p_minister AND status = 'sent';
      INSERT INTO public.inquiries (minister_id, sender_id, sender_tenant_id, sender_name, role, message, starts_on, ends_on, online, place, travel, pay)
        VALUES (p_minister, actor, p_tenant, church_name, coalesce(p_input->>'role', ''), p_input->>'message',
          (p_input->>'startsOn')::date, (p_input->>'endsOn')::date, coalesce((p_input->>'online')::boolean, false), coalesce(p_input->>'place', ''),
          coalesce(p_input->>'travel', ''), coalesce(p_input->>'pay', ''));
      outcome := 'sent';
    END IF;
  END IF;
  PERFORM public.inquiry_close();
  RETURN outcome;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.inquiry_invitations(p_tenant uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE result jsonb;
BEGIN
  IF public.inquiry_church_actor(p_tenant) IS NOT NULL THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'ministerId', i.minister_id, 'name', public.minister_card(i.minister_id, true)->>'displayName',
      'role', i.role, 'message', i.message, 'startsOn', i.starts_on, 'endsOn', i.ends_on, 'online', i.online, 'place', i.place, 'travel', i.travel, 'pay', i.pay,
      'status', public.inquiry_status(i.status, i.created_at), 'reply', i.reply, 'createdAt', i.created_at,
      -- The first day one may be sent again after a no, at least 30 days on: the same day inquiry_invite holds to.
      'againFrom', CASE WHEN i.status = 'declined' AND (date_trunc('day', (i.answered_at + interval '30 days') AT TIME ZONE 'UTC') + interval '1 day') AT TIME ZONE 'UTC' > now() THEN (date_trunc('day', (i.answered_at + interval '30 days') AT TIME ZONE 'UTC') + interval '1 day') AT TIME ZONE 'UTC' END) ORDER BY i.created_at DESC, i.id), '[]')
    INTO result FROM (SELECT * FROM public.inquiries WHERE sender_tenant_id = p_tenant ORDER BY created_at DESC, id LIMIT 100) i;
  END IF;
  PERFORM public.inquiry_close();
  RETURN result;
END $function$;
--> statement-breakpoint
-- The key that stands for an address goes with the account, with an accepted invitation, and with the daily clean-up once the wait is over.
CREATE FUNCTION public.serving_forget(p_keys text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.serving_forget', true), '');
BEGIN
  PERFORM set_config('app.serving_forget', 'on', true);
  UPDATE public.volunteer_invitations SET repeat_key = NULL WHERE repeat_key = ANY(p_keys);
  PERFORM set_config('app.serving_forget', previous, true);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.serving_forget(text[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.serving_forget(text[]) TO harvest_app;--> statement-breakpoint
DO $$
DECLARE
  sweep text := pg_get_functiondef('public.retention_rule_batch(text,integer)'::regprocedure);
  respond text := pg_get_functiondef('public.serving_respond(uuid,text,boolean)'::regprocedure);
  swept constant text := 'SET status = ''expired'', email = NULL, invited_member_id = NULL FROM candidates c WHERE (i.tenant_id, i.id) = (c.tenant_id, c.id);
    GET DIAGNOSTICS anonymised = ROW_COUNT;';
  accepted constant text := 'UPDATE public.volunteer_invitations SET status = ''accepted'', email = NULL, invited_member_id = NULL, responded_at = now(), accepted_by = me.id';
  forgetting constant text := 'current_setting(''app.serving_forget'', true) = ''on''';
  scope constant text := 'current_setting(''app.retention_jobs'', true) = ''on''';
BEGIN
  EXECUTE format('CREATE POLICY serving_forget_read ON public.volunteer_invitations FOR SELECT TO %I USING (%s)', current_user, forgetting);
  EXECUTE format('CREATE POLICY serving_forget ON public.volunteer_invitations FOR UPDATE TO %I USING (%s) WITH CHECK (%s AND repeat_key IS NULL)', current_user, forgetting, forgetting);
  EXECUTE format('CREATE POLICY serving_sweep_key ON public.volunteer_invitations FOR UPDATE TO %I USING (%s AND status <> ''pending'') WITH CHECK (%s AND status <> ''pending'' AND repeat_key IS NULL)', current_user, scope, scope);
  IF length(sweep) - length(replace(sweep, swept, '')) <> length(swept) OR length(respond) - length(replace(respond, accepted, '')) <> length(accepted) THEN
    RAISE EXCEPTION 'u07 gaps: expected one anchor';
  END IF;
  EXECUTE replace(sweep, swept, swept || '
    UPDATE public.volunteer_invitations SET repeat_key = NULL WHERE repeat_key IS NOT NULL AND status <> ''pending'' AND expires_at <= now() - interval ''31 days'';');
  -- A yes ends the wait for that address on that team, this invitation's key and any earlier one.
  EXECUTE replace(respond, accepted, 'UPDATE public.volunteer_invitations SET repeat_key = NULL WHERE tenant_id = tenant AND role_id = invitation.role_id AND status <> ''pending''
        AND repeat_key IN (SELECT i.repeat_key FROM public.volunteer_invitations i WHERE i.tenant_id = tenant AND i.role_id = invitation.role_id AND i.status = ''pending'' AND i.email = me.email);
      ' || accepted || ', repeat_key = NULL');
END $$;
--> statement-breakpoint
-- The new scope flag is cleared by every scope reset, like the other definer flags.
DO $$
DECLARE definition text; patched text; anchor constant text := quote_literal('app.access_target') || ',';
BEGIN
  FOREACH definition IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    patched := pg_get_functiondef(definition::regprocedure);
    IF length(patched) - length(replace(patched, anchor, '')) <> length(anchor) THEN RAISE EXCEPTION 'u07 gaps: unexpected body of %', definition; END IF;
    EXECUTE replace(patched, anchor, anchor || quote_literal('app.serving_forget') || ',');
  END LOOP;
END $$;
