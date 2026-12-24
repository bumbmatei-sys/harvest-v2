-- The newest follow-up consent among the person's records in this ministry decides: a later grant supersedes an earlier withdrawal, so a fresh
-- response with fresh consent allows questions again. Asking from a case still needs that case's own consent to stand (followup_consent_effective).
CREATE OR REPLACE FUNCTION public.followup_offer_refused(p_tenant uuid, p_user text) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.tenant_id', true), ''); refused boolean;
BEGIN
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  SELECT k.status = 'withdrawn' INTO refused FROM public.contact_consents k
    WHERE k.tenant_id = p_tenant AND k.purpose = 'outreach_follow_up' AND k.redacted_at IS NULL AND k.contact_id IN (
      SELECT c.contact_id FROM public.connect_response_subjects s JOIN public.followup_cases c ON c.tenant_id = s.tenant_id AND c.response_id = s.response_id
      WHERE s.tenant_id = p_tenant AND s.user_id = p_user)
    ORDER BY k.recorded_at DESC, k.occurred_at DESC, k.id DESC LIMIT 1;
  PERFORM set_config('app.tenant_id', previous, true);
  RETURN coalesce(refused, false);
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.followup_offer_create(p_tenant uuid, p_case uuid, p_kind text, p_target uuid, p_title text, p_path text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); c public.followup_cases; person text; made uuid;
BEGIN
  c := public.followup_offer_case(p_tenant, p_case);
  SELECT s.user_id INTO person FROM public.connect_response_subjects s WHERE s.tenant_id = p_tenant AND s.response_id = c.response_id;
  IF c.state IN ('closed', 'withdrawn') OR NOT public.followup_consent_effective(p_tenant, c.response_id)
    OR (person IS NOT NULL AND public.followup_offer_refused(p_tenant, person)) THEN
    RAISE EXCEPTION 'follow-up consent is not in effect' USING ERRCODE = '23514';
  END IF;
  IF person IS NULL THEN RAISE EXCEPTION 'this person has no account' USING ERRCODE = '23514'; END IF;
  INSERT INTO public.followup_offers (tenant_id, case_id, user_id, kind, target_id, title, path, ministry, created_by)
    SELECT p_tenant, p_case, person, p_kind, p_target, left(p_title, 200), p_path, left(w.name, 200), actor FROM public.workspaces w WHERE w.tenant_id = p_tenant
    ON CONFLICT (tenant_id, user_id, kind, target_id) DO UPDATE SET status = 'waiting', case_id = excluded.case_id, title = excluded.title, path = excluded.path,
      ministry = excluded.ministry, created_by = excluded.created_by, created_at = now(), answered_at = NULL WHERE followup_offers.status = 'withdrawn'
    RETURNING id INTO made;
  IF made IS NULL THEN RAISE EXCEPTION 'already asked' USING ERRCODE = '23505'; END IF;
  INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata) VALUES (p_tenant, actor, 'followup.offer.ask', p_case::text,
    jsonb_build_object('kind', p_kind, 'target', p_target));
  RETURN made;
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.followup_offers_for_case(p_tenant uuid, p_case uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); c public.followup_cases; person text; open boolean; manager boolean;
BEGIN
  c := public.followup_offer_case(p_tenant, p_case);
  manager := public.followup_actor_role(p_tenant) IN ('owner', 'admin');
  SELECT s.user_id INTO person FROM public.connect_response_subjects s WHERE s.tenant_id = p_tenant AND s.response_id = c.response_id;
  open := person IS NOT NULL AND c.state NOT IN ('closed', 'withdrawn') AND public.followup_consent_effective(p_tenant, c.response_id)
    AND NOT public.followup_offer_refused(p_tenant, person);
  -- Each thing is asked once per person, so what was asked from any case is left out of what can be asked. The answers shown are those of the cases
  -- this person may see: all of them for an owner or admin, only their own assigned cases for a member.
  RETURN jsonb_build_object('canAsk', open,
    'taken', coalesce((SELECT jsonb_agg(o.kind || ':' || o.target_id::text) FROM public.followup_offers o WHERE o.tenant_id = p_tenant AND o.user_id = person AND o.status <> 'withdrawn'), '[]'::jsonb),
    'offers', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'targetId', o.target_id, 'title', o.title,
      'status', CASE WHEN o.status = 'waiting' AND public.followup_offer_path(o.tenant_id, o.kind, o.target_id) IS NULL THEN 'unavailable' ELSE o.status END)
      ORDER BY o.created_at, o.id)
    FROM public.followup_offers o WHERE o.tenant_id = p_tenant AND o.user_id = person
      AND (manager OR EXISTS (SELECT FROM public.followup_cases own WHERE own.tenant_id = p_tenant AND own.id = o.case_id AND own.assignee_id = actor))), '[]'::jsonb));
END $$;--> statement-breakpoint
-- Whoever may run the volunteer teams sees a minister by their profile name until they accept, never by the account name.
CREATE OR REPLACE FUNCTION public.inquiry_minister_names(p_tenant uuid) RETURNS TABLE(account_id text, display_name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
BEGIN
  -- Sets the scope the profile reads need; who may ask is decided just below.
  PERFORM public.inquiry_church_actor(p_tenant);
  IF EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor
      AND public.access_role(m.tenant_id, m.user_id, 'volunteers', m.role_id) IN ('owner', 'admin')) THEN
    RETURN QUERY SELECT m.user_id, m.display_name FROM public.inquiries i JOIN public.minister_profiles m ON m.id = i.minister_id
      WHERE i.sender_tenant_id = p_tenant AND i.status = 'accepted';
  END IF;
  PERFORM public.inquiry_close();
END $$;--> statement-breakpoint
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
