ALTER TABLE "followup_cases" ADD COLUMN "due_on" date;--> statement-breakpoint
ALTER TABLE "followup_cases" ADD COLUMN "next_action" text;--> statement-breakpoint
ALTER TABLE "followup_cases" ADD CONSTRAINT "followup_case_next_action" CHECK ("followup_cases"."next_action" in ('call', 'message', 'meet'));--> statement-breakpoint
GRANT SELECT (due_on, next_action) ON public.followup_cases TO harvest_app;--> statement-breakpoint
-- What happens next on a case, and by which day. Owners and admins on any open case, the assigned member on their own. The state, the person on it and
-- the version stay as they are; a change someone else made first is still refused, so a plan is never put on a case that has moved.
CREATE FUNCTION public.followup_plan_case(p_tenant uuid, p_case uuid, p_due date, p_next text, p_version integer) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); actor_role text; c public.followup_cases; manager boolean;
BEGIN
  actor_role := public.followup_actor_role(p_tenant);
  manager := actor_role IN ('owner', 'admin');
  SELECT * INTO c FROM public.followup_cases f WHERE f.tenant_id = p_tenant AND f.id = p_case FOR UPDATE;
  IF NOT FOUND THEN
    IF manager THEN RAISE EXCEPTION 'case not found' USING ERRCODE = 'P0002'; END IF;
    RAISE EXCEPTION 'follow-up access denied' USING ERRCODE = '42501';
  END IF;
  IF NOT manager AND (c.assignee_id IS DISTINCT FROM actor OR c.state IN ('closed', 'withdrawn')) THEN RAISE EXCEPTION 'follow-up access denied' USING ERRCODE = '42501'; END IF;
  IF c.state IN ('closed', 'withdrawn') THEN RAISE EXCEPTION 'case transition is not allowed' USING ERRCODE = '23514'; END IF;
  IF c.version <> p_version THEN RAISE EXCEPTION 'case version conflict' USING ERRCODE = '40001'; END IF;
  UPDATE public.followup_cases f SET due_on = p_due, next_action = p_next WHERE f.tenant_id = p_tenant AND f.id = p_case;
  INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata) VALUES (p_tenant, actor, 'followup.case.plan', p_case::text,
    jsonb_strip_nulls(jsonb_build_object('due', p_due, 'next', p_next)));
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.followup_plan_case(uuid, uuid, date, text, integer) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.followup_plan_case(uuid, uuid, date, text, integer) TO harvest_app;--> statement-breakpoint
-- U07-06: after a minister accepts a ministry's inquiry, its owner or admin may invite them to a team. The account's address is read by the server alone,
-- to address the usual serving invitation; the ministry is shown the name only, and nothing is granted until the minister accepts that invitation.
CREATE FUNCTION public.inquiry_accepted_account(p_tenant uuid, p_inquiry uuid) RETURNS TABLE(account_id text, address text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public.inquiry_church_actor(p_tenant) IS NOT NULL THEN
    RETURN QUERY SELECT u.id, lower(u.email) FROM public.inquiries i JOIN public.minister_profiles m ON m.id = i.minister_id JOIN public.users u ON u.id = m.user_id
      WHERE i.id = p_inquiry AND i.sender_tenant_id = p_tenant AND i.status = 'accepted'
        AND NOT EXISTS (SELECT FROM public.inquiry_blocks b WHERE b.blocker_user_id = m.user_id AND b.blocked_tenant_id = p_tenant);
  END IF;
  PERFORM public.inquiry_close();
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.inquiry_accepted_account(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.inquiry_accepted_account(uuid, uuid) TO harvest_app;
