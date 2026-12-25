-- The "Waiting" list: the follow-up questions still waiting for a person's answer, for who may see them on the case: owners and admins all of
-- them, a member those of their own open cases. A question about something no longer published is not waiting.
CREATE FUNCTION public.followup_offers_waiting(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); actor_role text; result jsonb;
BEGIN
  actor_role := public.followup_actor_role(p_tenant);
  IF actor IS NULL OR coalesce(actor_role, '') NOT IN ('owner', 'admin', 'member') THEN RETURN '[]'::jsonb; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'caseId', o.case_id, 'contactId', c.contact_id, 'title', o.title, 'createdAt', o.created_at) ORDER BY o.created_at DESC, o.id), '[]')
  INTO result FROM (SELECT * FROM public.followup_offers WHERE tenant_id = p_tenant AND status = 'waiting' ORDER BY created_at DESC, id LIMIT 200) o
  JOIN public.followup_cases c ON c.tenant_id = o.tenant_id AND c.id = o.case_id
  WHERE (actor_role IN ('owner', 'admin') OR (c.assignee_id = actor AND c.state NOT IN ('closed', 'withdrawn')))
    AND public.followup_offer_path(o.tenant_id, o.kind, o.target_id) IS NOT NULL;
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.followup_offers_waiting(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.followup_offers_waiting(uuid) TO harvest_app;
