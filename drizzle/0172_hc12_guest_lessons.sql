-- HC-12: receipt-only guest reading of the Connect beginner course becomes a ministry setting, off by default.
-- The founder's decision on whether a guest may read lessons with only an intake receipt (#356) is still open, so
-- nothing changes for a ministry until a Connect owner or admin switches it on. Offer and explicit enrolment are unchanged.
ALTER TABLE "connect_course_settings" ADD COLUMN "guest_lessons" boolean DEFAULT false NOT NULL;--> statement-breakpoint

DROP FUNCTION public.connect_course_settings_access(uuid,boolean,uuid);--> statement-breakpoint

-- Only Connect owners and admins can see or change the settings. A chosen item must be an available, free, guest-visible
-- course in the same ministry. A null p_guest keeps the stored value.
CREATE FUNCTION public.connect_course_settings_access(p_tenant uuid, p_write boolean, p_item uuid, p_guest boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),'');
  prior text := coalesce(current_setting('app.tenant_id',true),''); result jsonb; guest boolean;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM set_config('app.tenant_id',prior,true);
  PERFORM set_config('app.user_id',coalesce(actor,''),true);
  IF actor IS NULL OR p_tenant::text IS DISTINCT FROM prior THEN RETURN NULL; END IF;
  PERFORM 1 FROM public.workspace_members m WHERE m.tenant_id=p_tenant AND m.user_id=actor
    AND public.access_role(m.tenant_id,m.user_id,'connect',m.role_id) IN ('owner','admin') FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM set_config('app.catalog_tenant',p_tenant::text,true);
  SELECT c.guest_lessons INTO guest FROM public.connect_course_settings c WHERE c.tenant_id=p_tenant;
  IF p_write IS NOT TRUE THEN
    SELECT beginner_course_id INTO p_item FROM public.connect_course_settings WHERE tenant_id=p_tenant;
  ELSIF p_item IS NULL OR EXISTS (
    SELECT FROM public.catalog_items i LEFT JOIN public.catalog_landings l ON l.tenant_id=i.tenant_id AND l.item_id=i.id
      WHERE i.tenant_id=p_tenant AND i.id=p_item AND i.kind='course' AND i.state='published'
      AND i.visibility IN ('listed','unlisted','public') AND l.price_cents IS NULL
  ) THEN
    guest := coalesce(p_guest, guest, false);
    INSERT INTO public.connect_course_settings(tenant_id,beginner_course_id,guest_lessons) VALUES(p_tenant,p_item,guest)
      ON CONFLICT(tenant_id) DO UPDATE SET beginner_course_id=excluded.beginner_course_id,
        guest_lessons=coalesce(p_guest, public.connect_course_settings.guest_lessons)
      RETURNING public.connect_course_settings.guest_lessons INTO guest;
  ELSE
    PERFORM set_config('app.catalog_tenant','',true);
    RETURN NULL;
  END IF;
  result := jsonb_build_object('beginnerCourseId',p_item,'guestLessons',coalesce(guest,false));
  PERFORM set_config('app.catalog_tenant','',true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.connect_course_settings_access(uuid,boolean,uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.connect_course_settings_access(uuid,boolean,uuid,boolean) TO harvest_app;--> statement-breakpoint

-- Same as 0166 except that 'start' (published lessons without an account) needs the ministry's guest_lessons switch.
-- The course still receives no response, contact, consent or receipt identity.
CREATE OR REPLACE FUNCTION public.connect_beginner_course(p_kind text, p_code text, p_hash text, p_action text, p_slug text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),'');
  mode text := current_setting('app.connect_intake_mode',true); s record; item record; result jsonb;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  IF mode IS DISTINCT FROM 'synthetic' OR NOT coalesce(p_hash ~ '^[a-f0-9]{64}$',false)
    OR p_action IS NULL OR p_action NOT IN ('offer','start','enrol') OR (p_action='enrol' AND actor IS NULL) THEN RETURN NULL; END IF;
  PERFORM set_config('app.connect_intake_mode','synthetic',true);
  <<resolve>>
  BEGIN
    SELECT * INTO s FROM public.connect_intake_source(p_kind,p_code);
    IF NOT FOUND THEN EXIT resolve; END IF;
    IF NOT EXISTS (
      SELECT FROM public.connect_intake_receipts x JOIN public.campaign_responses r
        ON (r.tenant_id,r.id)=(x.tenant_id,x.response_id)
      WHERE x.tenant_id=s.tenant AND x.receipt_hash=p_hash AND r.campaign_id=s.campaign AND r.link_id=s.link
        AND r.status='pending' AND r.expires_at>now()
    ) THEN EXIT resolve; END IF;

    PERFORM set_config('app.catalog_tenant',s.tenant::text,true);
    SELECT i.slug,i.title,i.summary,c.guest_lessons,CASE WHEN p_action='start' AND c.guest_lessons THEN (
      SELECT coalesce(jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'body',l.body,
        'video',CASE WHEN l.video_id IS NOT NULL THEN jsonb_build_object('provider',l.video_provider,'id',l.video_id) END)
        ORDER BY l.position),'[]'::jsonb)
      FROM public.catalog_lessons l WHERE l.tenant_id=i.tenant_id AND l.item_id=i.id AND l.published
    ) END AS lessons INTO item FROM public.connect_course_settings c
      JOIN public.catalog_items i ON i.tenant_id=c.tenant_id AND i.id=c.beginner_course_id
      LEFT JOIN public.catalog_landings l ON l.tenant_id=i.tenant_id AND l.item_id=i.id
      WHERE c.tenant_id=s.tenant AND i.kind='course' AND i.state='published'
        AND i.visibility IN ('listed','unlisted','public') AND l.price_cents IS NULL;
    IF NOT FOUND OR (p_action <> 'offer' AND item.slug IS DISTINCT FROM p_slug)
      OR (p_action='start' AND item.guest_lessons IS NOT TRUE) THEN EXIT resolve; END IF;
    IF p_action='enrol' THEN
      PERFORM set_config('app.user_id',actor,true);
      result := public.catalog_access(item.slug,'enrol');
      EXIT resolve;
    END IF;
    result := jsonb_build_object('slug',item.slug,'title',item.title,'summary',item.summary,'guestLessons',item.guest_lessons);
    IF p_action='start' THEN
      result := result || jsonb_build_object('lessons', item.lessons);
    END IF;
  END resolve;
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.connect_beginner_course(text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.connect_beginner_course(text,text,text,text,text) TO harvest_app;
--> statement-breakpoint

-- HC-12 welcome journey: the next published events of ONE community, for one of its active members. The Events list
-- (events_operate 'list') spans the whole ministry, so the welcome needs this narrow read: only events linked to this
-- community, published, not yet ended, that the caller is admitted to through the community (events_sources), at most 10.
-- Returns only id, title, start, end, time zone and location. Resets the community definer scope on entry and exit.
CREATE FUNCTION public.community_welcome_events(p_tenant uuid, p_community uuid, p_from timestamptz, p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),'');
  moment timestamptz := now(); result jsonb;
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.events_tenant','',true);
  IF actor IS NULL OR p_tenant IS NULL OR p_community IS NULL OR p_from IS NULL OR p_limit IS NULL OR p_limit < 1 THEN RETURN NULL; END IF;
  PERFORM set_config('app.events_tenant',p_tenant::text,true);
  PERFORM set_config('app.community_definer_tenant',p_tenant::text,true);
  IF EXISTS (SELECT FROM public.community_memberships m JOIN public.communities c ON c.tenant_id=m.tenant_id AND c.id=m.community_id
      WHERE m.tenant_id=p_tenant AND m.community_id=p_community AND m.user_id=actor AND m.status='active' AND c.status='published') THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.id,'title',q.title,'startsAt',q.starts_at,'endsAt',q.ends_at,
        'timeZone',q.time_zone,'location',q.location) ORDER BY q.starts_at,q.id),'[]'::jsonb) INTO result
    FROM (SELECT e.id,e.title,e.starts_at,e.ends_at,e.time_zone,e.location FROM public.events e
      JOIN public.community_event_links l ON l.tenant_id=e.tenant_id AND l.event_id=e.id AND l.community_id=p_community
      WHERE e.tenant_id=p_tenant AND e.status='published' AND e.published_at IS NOT NULL
        AND e.ends_at>p_from AND e.starts_at<p_from+interval '100 days'
        AND public.events_sources(p_tenant,e.id,actor,moment)<>'{}'::jsonb
      ORDER BY e.starts_at,e.id LIMIT least(p_limit,10)) q;
  END IF;
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.events_tenant','',true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.community_welcome_events(uuid,uuid,timestamptz,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_welcome_events(uuid,uuid,timestamptz,integer) TO harvest_app;
