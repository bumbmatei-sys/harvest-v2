ALTER TABLE "community_applications" ADD COLUMN "dismissed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "community_invites" ADD COLUMN "declined_at" timestamp with time zone;
--> statement-breakpoint
-- The invited person says no. Only the address the invitation was sent to, verified, can do it; the link stops working with it.
CREATE FUNCTION public.community_invite_decline(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); mine text; i record;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'community access denied' USING ERRCODE = '42501'; END IF;
  SELECT encode(sha256(convert_to(lower(btrim(u.email)), 'UTF8')), 'hex') INTO mine FROM public.users u WHERE u.id = actor AND u.email_verified;
  IF mine IS NULL THEN RETURN 'not_found'; END IF;
  PERFORM set_config('app.community_resolve_email', mine, true);
  SELECT * INTO i FROM public.community_invites v WHERE v.id = p_id AND v.email_hash = mine AND v.redeemed_at IS NULL AND v.revoked_at IS NULL;
  IF NOT FOUND THEN PERFORM public.community_definer_reset(); RETURN 'not_found'; END IF;
  PERFORM set_config('app.community_definer_tenant', i.tenant_id::text, true);
  UPDATE public.community_invites SET revoked_at = now(), declined_at = now() WHERE id = i.id AND revoked_at IS NULL AND redeemed_at IS NULL;
  IF FOUND THEN
    INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id) VALUES (i.tenant_id, actor, 'community.invite_decline', i.community_id::text);
  END IF;
  PERFORM public.community_definer_reset();
  RETURN 'declined';
END $$;
REVOKE ALL ON FUNCTION public.community_invite_decline(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_invite_decline(uuid) TO harvest_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.community_my_applications() RETURNS SETOF jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); ids text;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'community access denied' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('app.community_resolve_user', actor, true);
  SELECT string_agg(a.community_id::text, ',') INTO ids FROM public.community_applications a
    WHERE a.user_id = actor AND (a.status IN ('pending', 'info_requested') OR (a.status = 'declined' AND a.dismissed_at IS NULL));
  PERFORM set_config('app.community_resolve_ids', coalesce(ids, ''), true);
  RETURN QUERY SELECT jsonb_build_object('id', a.id, 'slug', c.slug, 'name', c.name, 'status', a.status, 'infoRequest', a.info_request,
      'answers', a.answers, 'questionsVersion', a.questions_version, 'joinQuestions', c.join_questions, 'currentQuestionsVersion', c.questions_version,
      'updatedAt', a.updated_at,
      -- Whether the community's own rules let this person ask again from its public page.
      'canApply', c.status = 'published' AND c.visibility <> 'hidden' AND (c.allow_open OR c.allow_apply) AND c.pricing = 'free')
    FROM public.community_applications a JOIN public.communities c ON c.tenant_id = a.tenant_id AND c.id = a.community_id
    -- A declined request leaves the list when the person removes it or has asked again since.
    WHERE a.user_id = actor AND (a.status IN ('pending', 'info_requested') OR (a.status = 'declined' AND a.dismissed_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.community_applications later WHERE later.user_id = actor AND later.community_id = a.community_id AND later.created_at > a.created_at)))
    ORDER BY a.updated_at DESC;
  PERFORM public.community_definer_reset();
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.community_application_update(p_id uuid, p_action text, p_answers jsonb, p_questions_version integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); a record; c record;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'community access denied' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('app.community_resolve_user', actor, true);
  SELECT * INTO a FROM public.community_applications WHERE id = p_id AND user_id = actor FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.community_definer_reset(); RETURN 'not_found'; END IF;
  PERFORM set_config('app.community_definer_tenant', a.tenant_id::text, true);
  IF p_action = 'withdraw' THEN
    IF a.status NOT IN ('pending', 'info_requested') THEN PERFORM public.community_definer_reset(); RETURN 'invalid_state'; END IF;
    UPDATE public.community_applications SET status = 'withdrawn', decided_at = now(), updated_at = now() WHERE id = a.id;
    INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id) VALUES (a.tenant_id, actor, 'community.application_withdraw', a.community_id::text);
  ELSIF p_action = 'resubmit' THEN
    IF a.status <> 'info_requested' THEN PERFORM public.community_definer_reset(); RETURN 'invalid_state'; END IF;
    SELECT * INTO c FROM public.communities WHERE tenant_id = a.tenant_id AND id = a.community_id;
    IF p_questions_version IS DISTINCT FROM c.questions_version THEN PERFORM public.community_definer_reset(); RETURN 'questions_changed'; END IF;
    IF NOT public.community_answers_valid(c.join_questions, coalesce(p_answers, '{}'::jsonb)) THEN PERFORM public.community_definer_reset(); RETURN 'answers_invalid'; END IF;
    UPDATE public.community_applications SET status = 'pending', answers = coalesce(p_answers, '{}'::jsonb), questions_version = c.questions_version,
      info_request = NULL, updated_at = now() WHERE id = a.id;
    INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id) VALUES (a.tenant_id, actor, 'community.application_resubmit', a.community_id::text);
  ELSIF p_action = 'dismiss' THEN
    IF a.status <> 'declined' THEN PERFORM public.community_definer_reset(); RETURN 'invalid_state'; END IF;
    UPDATE public.community_applications SET dismissed_at = now() WHERE id = a.id;
  ELSE
    PERFORM public.community_definer_reset(); RETURN 'invalid_action';
  END IF;
  PERFORM public.community_definer_reset();
  RETURN 'updated';
END $$;
--> statement-breakpoint
-- "Show in communities": which communities an event is shown in, for the ministry's own managers. The app role has no read on the table.
CREATE FUNCTION public.event_community_ids(p_tenant uuid, p_event uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior text := coalesce(current_setting('app.events_tenant', true), '');
  ids jsonb; missing jsonb := '{"outcome":"not_found"}';
BEGIN
  PERFORM public.community_definer_reset();
  IF actor IS NULL OR p_tenant IS NULL OR p_event IS NULL THEN RETURN missing; END IF;
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  IF NOT public.events_is_manager(p_tenant, actor)
     OR NOT EXISTS (SELECT FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event) THEN
    PERFORM set_config('app.events_tenant', prior, true); RETURN missing;
  END IF;
  SELECT coalesce(jsonb_agg(l.community_id), '[]'::jsonb) INTO ids FROM public.community_event_links l WHERE l.tenant_id = p_tenant AND l.event_id = p_event;
  PERFORM set_config('app.events_tenant', prior, true);
  RETURN jsonb_build_object('outcome', 'ok', 'data', ids);
END $$;
REVOKE ALL ON FUNCTION public.event_community_ids(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_community_ids(uuid, uuid) TO harvest_app;
