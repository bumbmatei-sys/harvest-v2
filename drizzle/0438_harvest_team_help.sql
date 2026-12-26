-- Help's staff functions go through the Harvest team gate: an active role and the second check of this session, 12 hours for the lists and 15 minutes for a report,
-- a picture and every change. Their bodies are otherwise those of 0392.
CREATE FUNCTION public.help_staff_list_scope() RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
BEGIN
  PERFORM public.platform_staff_require('answer', false);
  PERFORM set_config('app.help_staff', 'on', true);
  RETURN actor;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.help_staff_list_scope() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.help_staff_open_scope(p_publish boolean) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
BEGIN
  -- A report, a picture and every change need the second check from the last 15 minutes (the Harvest team's one gate, 0422).
  PERFORM public.platform_staff_require(CASE WHEN p_publish THEN 'publish' ELSE 'answer' END, true);
  PERFORM set_config('app.help_staff', 'on', true);
  RETURN actor;
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.help_staff_list(p_state text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.help_staff_list_scope(); result jsonb;
BEGIN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'state', r.state, 'start', left(r.body, 140), 'weight', r.weight, 'topic', r.topic, 'screen', r.details->>'screen', 'createdAt', r.created_at, 'lastMessageAt', r.last_message_at,
      'ministries', (SELECT count(DISTINCT m.tenant_id) FROM public.workspace_members m WHERE m.user_id = r.user_id)) ORDER BY r.last_message_at DESC, r.id), '[]'::jsonb) INTO result
    FROM (SELECT * FROM public.help_reports h WHERE p_state IS NULL OR h.state = p_state ORDER BY h.last_message_at DESC, h.id LIMIT 200) r;
  PERFORM public.platform_staff_log(actor, 'help.list', 'help_report', coalesce(p_state, 'all'), NULL);
  PERFORM set_config('app.help_staff', '', true);
  RETURN result;
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.help_staff_published() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := public.help_staff_list_scope(); result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'issues', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'body', i.body, 'state', i.state, 'published', i.published_at IS NOT NULL,
      'count', (SELECT count(*) FROM public.help_issue_votes v WHERE v.issue_id = i.id)) ORDER BY i.updated_at DESC, i.id), '[]'::jsonb) FROM public.help_issues i),
    'news', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'picture', n.picture, 'published', n.published_at IS NOT NULL, 'updatedAt', n.updated_at) ORDER BY n.updated_at DESC, n.id), '[]'::jsonb) FROM public.help_news n))
    INTO result;
  PERFORM set_config('app.help_staff', '', true);
  RETURN result;
END $$;
