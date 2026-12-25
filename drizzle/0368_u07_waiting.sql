-- The "Waiting" list: the follow-up questions still waiting for a person's answer, for who may see them on the case: owners and admins all of
-- them, a member those of their own open cases. A question about something no longer published is not waiting. The reader's own are chosen
-- first and the newest 200 of those are listed.
CREATE FUNCTION public.followup_offers_waiting(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); actor_role text; result jsonb; prior_flag text := coalesce(current_setting('app.followup_offer', true), '');
BEGIN
  actor_role := public.followup_actor_role(p_tenant);
  IF actor IS NULL OR coalesce(actor_role, '') NOT IN ('owner', 'admin', 'member') THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.followup_offer', 'on', true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'caseId', w.case_id, 'contactId', w.contact_id, 'title', w.title, 'createdAt', w.created_at) ORDER BY w.created_at DESC, w.id), '[]')
  INTO result FROM (
    SELECT o.id, o.case_id, c.contact_id, o.title, o.created_at FROM public.followup_offers o
    JOIN public.followup_cases c ON c.tenant_id = o.tenant_id AND c.id = o.case_id
    WHERE o.tenant_id = p_tenant AND o.status = 'waiting'
      AND (actor_role IN ('owner', 'admin') OR (c.assignee_id = actor AND c.state NOT IN ('closed', 'withdrawn')))
      AND public.followup_offer_path(o.tenant_id, o.kind, o.target_id) IS NOT NULL
    ORDER BY o.created_at DESC, o.id LIMIT 200) w;
  PERFORM set_config('app.followup_offer', prior_flag, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.followup_offers_waiting(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.followup_offers_waiting(uuid) TO harvest_app;
