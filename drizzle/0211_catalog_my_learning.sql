-- "My learning" (Library, Learning): the caller's own courses across ministries, read-only.
-- One new owner-role read path: the caller's own course entitlements, active only while app.catalog_my_learning is on. The flag joins the shared
-- owner-scope clears (blog_scope_clear, account_self_reset, community_definer_reset), so every other definer blanks it on entry.
DO $$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.live_notes_doc') || ',';
  addition constant text := quote_literal('app.catalog_my_learning') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_get_functiondef(signature::regprocedure);
    IF length(definition) - length(replace(definition,anchor,'')) <> length(anchor) THEN
      RAISE EXCEPTION 'expected one owner scope anchor in %',signature;
    END IF;
    EXECUTE replace(definition,anchor,anchor || addition);
  END LOOP;
END $$;--> statement-breakpoint
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY catalog_my_learning ON public.entitlements FOR SELECT TO %I
    USING (user_id = nullif(current_setting('app.user_id', true), '') AND resource_type = 'course'
      AND current_setting('app.catalog_my_learning', true) = 'on')$p$, current_user);
END $$;--> statement-breakpoint
-- The caller's courses, most recent activity first (at most 50 of their 200 newest course grants). A course is listed only while the caller's grant
-- is active (not revoked, started, not ended) and catalog_access(slug, 'metadata') still answers for them: published, and for a community-only or
-- hidden item, on a published community shelf the caller can read. Counts are published lessons and the caller's completions of those; nobody
-- else's rows and no draft are read. Every app.* setting it sets (app.catalog_my_learning, app.catalog_tenant, app.catalog_learner_tenant) is saved
-- on entry and put back on every return.
CREATE FUNCTION public.catalog_my_learning() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
  prior_mine text := coalesce(current_setting('app.catalog_my_learning', true), '');
  prior_tenant text := coalesce(current_setting('app.catalog_tenant', true), '');
  prior_learner text := coalesce(current_setting('app.catalog_learner_tenant', true), '');
  grants jsonb := '[]'::jsonb; g jsonb; v_tenant uuid; v_item uuid; v_slug text; meta jsonb;
  lesson_count integer; done_count integer; next_lesson uuid; last_done timestamptz; listed jsonb := '[]'::jsonb;
BEGIN
  IF actor IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.catalog_slug', '', true);
  PERFORM set_config('app.catalog_tenant', '', true);
  PERFORM set_config('app.catalog_learner_tenant', '', true);
  PERFORM set_config('app.catalog_my_notes', '', true);
  PERFORM set_config('app.catalog_progress_tenant', '', true);

  PERFORM set_config('app.catalog_my_learning', 'on', true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('tenant', x.tenant_id, 'item', x.item_id, 'since', x.since) ORDER BY x.latest DESC), '[]'::jsonb) INTO grants
    FROM (SELECT e.tenant_id, e.catalog_item_id AS item_id, min(e.valid_from) AS since, max(e.created_at) AS latest FROM public.entitlements e
      WHERE e.user_id = actor AND e.resource_type = 'course' AND e.catalog_item_id IS NOT NULL AND e.revoked_at IS NULL
        AND e.valid_from <= now() AND (e.valid_until IS NULL OR e.valid_until > now())
      GROUP BY e.tenant_id, e.catalog_item_id ORDER BY max(e.created_at) DESC LIMIT 200) x;
  PERFORM set_config('app.catalog_my_learning', '', true);

  FOR g IN SELECT value FROM jsonb_array_elements(grants) LOOP
    v_tenant := (g ->> 'tenant')::uuid; v_item := (g ->> 'item')::uuid; v_slug := NULL;
    PERFORM set_config('app.catalog_tenant', v_tenant::text, true);
    SELECT i.slug INTO v_slug FROM public.catalog_items i WHERE i.tenant_id = v_tenant AND i.id = v_item AND i.kind = 'course' AND i.state = 'published';
    PERFORM set_config('app.catalog_tenant', '', true);
    CONTINUE WHEN v_slug IS NULL;
    -- The catalogue's own rules decide whether the caller may still see it (it clears the flags it uses on entry and exit).
    meta := public.catalog_access(v_slug, 'metadata', NULL);
    CONTINUE WHEN meta IS NULL OR meta ->> 'kind' IS DISTINCT FROM 'course';
    PERFORM set_config('app.catalog_tenant', v_tenant::text, true);
    PERFORM set_config('app.catalog_learner_tenant', v_tenant::text, true);
    SELECT count(*)::integer INTO lesson_count FROM public.catalog_lessons l WHERE l.tenant_id = v_tenant AND l.item_id = v_item AND l.published;
    SELECT count(*)::integer, max(p.completed_at) INTO done_count, last_done FROM public.catalog_progress p
      JOIN public.catalog_lessons l ON l.tenant_id = p.tenant_id AND l.item_id = p.item_id AND l.id = p.lesson_id
      WHERE p.tenant_id = v_tenant AND p.item_id = v_item AND p.user_id = actor AND l.published;
    SELECT l.id INTO next_lesson FROM public.catalog_lessons l WHERE l.tenant_id = v_tenant AND l.item_id = v_item AND l.published
      AND NOT EXISTS (SELECT FROM public.catalog_progress p WHERE p.tenant_id = l.tenant_id AND p.item_id = l.item_id AND p.lesson_id = l.id AND p.user_id = actor)
      ORDER BY l.position, l.id LIMIT 1;
    PERFORM set_config('app.catalog_learner_tenant', '', true);
    PERFORM set_config('app.catalog_tenant', '', true);
    listed := listed || jsonb_build_array(jsonb_build_object('slug', meta -> 'slug', 'title', meta -> 'title', 'summary', meta -> 'summary',
      'hasCover', coalesce((meta -> 'hasCover')::boolean, false), 'lessons', lesson_count, 'completed', done_count, 'nextLesson', next_lesson,
      'enrolledAt', g -> 'since', 'lastActivity', to_jsonb(greatest(last_done, (g ->> 'since')::timestamptz))));
  END LOOP;

  SELECT coalesce(jsonb_agg(r ORDER BY (r ->> 'lastActivity')::timestamptz DESC, r ->> 'slug'), '[]'::jsonb) INTO listed
    FROM (SELECT r FROM jsonb_array_elements(listed) r ORDER BY (r ->> 'lastActivity')::timestamptz DESC, r ->> 'slug' LIMIT 50) s;
  PERFORM set_config('app.catalog_my_learning', prior_mine, true);
  PERFORM set_config('app.catalog_tenant', prior_tenant, true);
  PERFORM set_config('app.catalog_learner_tenant', prior_learner, true);
  RETURN listed;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.catalog_my_learning', prior_mine, true);
  PERFORM set_config('app.catalog_tenant', prior_tenant, true);
  PERFORM set_config('app.catalog_learner_tenant', prior_learner, true);
  RAISE;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_my_learning() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_my_learning() TO harvest_app;
