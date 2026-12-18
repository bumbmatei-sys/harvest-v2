CREATE TABLE "event_public_pages" (
	"tenant_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"listed" boolean DEFAULT false NOT NULL,
	"online" boolean DEFAULT false NOT NULL,
	"show_location" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_public_pages_tenant_id_event_id_pk" PRIMARY KEY("tenant_id","event_id"),
	CONSTRAINT "event_public_pages_slug" UNIQUE("tenant_id","slug"),
	CONSTRAINT "event_public_slug" CHECK ("event_public_pages"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length("event_public_pages"."slug") <= 80)
);
--> statement-breakpoint
ALTER TABLE "event_public_pages" ADD CONSTRAINT "event_public_pages_tenant_id_event_id_events_tenant_id_id_fk" FOREIGN KEY ("tenant_id","event_id") REFERENCES "public"."events"("tenant_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- Public ministry events. The events tables are reachable only through owner definers scoped by app.events_tenant; this table follows the same rule.
ALTER TABLE public.event_public_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_public_pages FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_public_pages FROM PUBLIC, harvest_app;
CREATE POLICY event_owner_scope ON public.event_public_pages TO CURRENT_USER
  USING (tenant_id = nullif(current_setting('app.events_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.events_tenant', true), '')::uuid);
--> statement-breakpoint
-- An event manager (owner, admin, or a collaborator with Communities at manage) lists or unlists one event on the public page and says whether it is online. The slug is made once, from the title and the event id.
CREATE FUNCTION public.event_public_page_set(p_tenant uuid, p_event uuid, p_listed boolean, p_online boolean, p_show_location boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior text := coalesce(current_setting('app.events_tenant', true), '');
  ev public.events; base text; page public.event_public_pages; missing jsonb := '{"outcome":"not_found"}';
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR p_event IS NULL OR p_listed IS NULL OR p_online IS NULL OR p_show_location IS NULL THEN RETURN missing; END IF;
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  IF NOT public.events_is_manager(p_tenant, actor) THEN
    PERFORM set_config('app.events_tenant', prior, true); RETURN missing;
  END IF;
  SELECT * INTO ev FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event FOR UPDATE;
  IF NOT FOUND THEN PERFORM set_config('app.events_tenant', prior, true); RETURN missing; END IF;
  base := trim(BOTH '-' FROM left(regexp_replace(lower(ev.title), '[^a-z0-9]+', '-', 'g'), 60));
  IF base = '' THEN base := 'event'; END IF;
  INSERT INTO public.event_public_pages (tenant_id, event_id, slug, listed, online, show_location)
    VALUES (p_tenant, p_event, base || '-' || left(replace(p_event::text, '-', ''), 6), p_listed, p_online, p_show_location)
    ON CONFLICT (tenant_id, event_id) DO UPDATE SET listed = excluded.listed, online = excluded.online, show_location = excluded.show_location, updated_at = now()
    RETURNING * INTO page;
  PERFORM set_config('app.events_tenant', prior, true);
  RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('listed', page.listed, 'online', page.online, 'showLocation', page.show_location, 'slug', page.slug));
END $$;
REVOKE ALL ON FUNCTION public.event_public_page_set(uuid, uuid, boolean, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_public_page_set(uuid, uuid, boolean, boolean, boolean) TO harvest_app;
--> statement-breakpoint
CREATE FUNCTION public.event_public_page_state(p_tenant uuid, p_event uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior text := coalesce(current_setting('app.events_tenant', true), '');
  page public.event_public_pages; missing jsonb := '{"outcome":"not_found"}';
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR p_event IS NULL THEN RETURN missing; END IF;
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  IF NOT public.events_is_manager(p_tenant, actor)
     OR NOT EXISTS (SELECT FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event) THEN
    PERFORM set_config('app.events_tenant', prior, true); RETURN missing;
  END IF;
  SELECT * INTO page FROM public.event_public_pages WHERE tenant_id = p_tenant AND event_id = p_event;
  PERFORM set_config('app.events_tenant', prior, true);
  RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('listed', coalesce(page.listed, false), 'online', coalesce(page.online, false), 'showLocation', coalesce(page.show_location, false), 'slug', page.slug));
END $$;
REVOKE ALL ON FUNCTION public.event_public_page_state(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_public_page_state(uuid, uuid) TO harvest_app;
--> statement-breakpoint
-- What a visitor of a published link-in-bio page may see of its ministry's events: published, listed, not cancelled. The list is the upcoming ones; one slug is
-- also served after the event ended. A going count is an aggregate, never a name. NULL when the page is missing or unpublished.
CREATE FUNCTION public.ministry_public_events(p_handle text, p_slug text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.bio_scope_clear(false); prior_events text := coalesce(current_setting('app.events_tenant', true), '');
  page public.bio_pages; result jsonb;
BEGIN
  IF public.valid_bio_handle(p_handle) IS TRUE THEN
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT * INTO page FROM public.bio_pages WHERE handle = p_handle AND status = 'published';
    IF FOUND THEN
      PERFORM set_config('app.events_tenant', page.tenant_id::text, true);
      SELECT coalesce(jsonb_agg(jsonb_build_object('slug', q.slug, 'title', q.title, 'description', q.description, 'startsAt', q.starts_at, 'endsAt', q.ends_at,
          'timeZone', q.time_zone, 'online', q.online, 'location', CASE WHEN q.online OR NOT q.show_location THEN NULL ELSE q.location END, 'capacity', q.capacity, 'going', q.going)
        ORDER BY q.starts_at, q.slug), '[]'::jsonb) INTO result
      FROM (SELECT p.slug, e.title, e.description, e.starts_at, e.ends_at, e.time_zone, p.online, p.show_location, e.location, e.capacity,
          (SELECT count(*) FROM public.event_rsvps r WHERE r.tenant_id = e.tenant_id AND r.event_id = e.id AND r.state = 'going')::integer AS going
        FROM public.event_public_pages p JOIN public.events e ON e.tenant_id = p.tenant_id AND e.id = p.event_id
        WHERE p.tenant_id = page.tenant_id AND p.listed AND e.status = 'published'
          AND ((p_slug IS NULL AND e.ends_at > clock_timestamp()) OR p.slug = p_slug)
        ORDER BY e.starts_at, p.slug LIMIT 50) q;
    END IF;
  END IF;
  PERFORM public.bio_scope_restore(prior);
  PERFORM set_config('app.events_tenant', prior_events, true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.ministry_public_events(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ministry_public_events(text, text) TO harvest_app;
--> statement-breakpoint
-- Server-side only: the ministry and event ids of a listed public event, so a signed-in visitor's RSVP goes through the existing event rules. The route never returns them.
CREATE FUNCTION public.ministry_public_event_ref(p_handle text, p_slug text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.bio_scope_clear(false); prior_events text := coalesce(current_setting('app.events_tenant', true), '');
  page public.bio_pages; result jsonb;
BEGIN
  IF public.valid_bio_handle(p_handle) IS TRUE AND p_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT * INTO page FROM public.bio_pages WHERE handle = p_handle AND status = 'published';
    IF FOUND THEN
      PERFORM set_config('app.events_tenant', page.tenant_id::text, true);
      SELECT jsonb_build_object('tenantId', p.tenant_id, 'eventId', p.event_id) INTO result
        FROM public.event_public_pages p JOIN public.events e ON e.tenant_id = p.tenant_id AND e.id = p.event_id
        WHERE p.tenant_id = page.tenant_id AND p.slug = p_slug AND p.listed AND e.status = 'published' AND e.ends_at > clock_timestamp();
    END IF;
  END IF;
  PERFORM public.bio_scope_restore(prior);
  PERFORM set_config('app.events_tenant', prior_events, true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.ministry_public_event_ref(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ministry_public_event_ref(text, text) TO harvest_app;
--> statement-breakpoint
-- The public fundraising pages of a published link-in-bio page's ministry, for the "Direct my gift to" choice: slug, title, description and (only when the owner
-- shows the amount) the currency, each as give_public_page returns it. Nothing else of the page, no amounts and no gifts. NULL when the page is not published.
-- The flag holds the ministry id; it is set only inside ministry_public_give_pages, cleared before that returns, and listed in the three reset functions below.
CREATE POLICY ministry_give_list ON public.fundraising_pages FOR SELECT TO CURRENT_USER
  USING (tenant_id = nullif(current_setting('app.ministry_give_list', true), '')::uuid);
CREATE POLICY ministry_give_list ON public.fundraising_campaigns FOR SELECT TO CURRENT_USER
  USING (tenant_id = nullif(current_setting('app.ministry_give_list', true), '')::uuid);
CREATE FUNCTION public.ministry_public_give_pages(p_handle text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.give_scope_clear(); page public.bio_pages; slugs text[]; one text; view jsonb; result jsonb;
BEGIN
  IF public.valid_bio_handle(p_handle) IS TRUE THEN
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT * INTO page FROM public.bio_pages WHERE handle = p_handle AND status = 'published';
    IF FOUND THEN
      PERFORM set_config('app.ministry_give_list', page.tenant_id::text, true);
      SELECT coalesce(array_agg(p.slug ORDER BY p.updated_at DESC, p.slug), '{}') INTO slugs FROM (
        SELECT f.slug, f.updated_at FROM public.fundraising_pages f
        JOIN public.fundraising_campaigns c ON c.tenant_id = f.tenant_id AND c.id = f.fundraising_id AND c.status = 'published'
        WHERE f.tenant_id = page.tenant_id ORDER BY f.updated_at DESC, f.slug LIMIT 20) p;
      PERFORM set_config('app.ministry_give_list', '', true);
      result := '[]'::jsonb;
      FOREACH one IN ARRAY slugs LOOP
        view := public.give_public_page(one);
        IF view IS NOT NULL THEN
          result := result || jsonb_build_array(jsonb_build_object('slug', view->>'slug', 'title', view->>'title', 'description', view->'description',
            'currency', view #>> '{amount,currency}'));
        END IF;
      END LOOP;
    END IF;
  END IF;
  PERFORM public.give_scope_restore(prior);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.ministry_public_give_pages(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ministry_public_give_pages(text) TO harvest_app;
--> statement-breakpoint
-- Add the dedicated flag exactly once to each reset function. Found by name, so the latest body is the one changed; each body must hold app.events_tenant once.
DO $$ DECLARE fn text; def text; marker constant text := '''app.events_tenant''';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, marker, '')) <> length(marker) OR position('app.ministry_give_list' IN def) > 0 THEN
      RAISE EXCEPTION 'ministry give list: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, marker, marker || ',''app.ministry_give_list''');
  END LOOP;
END $$;
--> statement-breakpoint
-- A visitor's own RSVP to a listed, published, not ended event of a published ministry page: signed in only, only the caller's own row (going or not going),
-- capacity checked under the event row lock, no membership, contact, consent or email. The row's source is a fixed "public" marker, which events_occupied
-- counts while the event stays listed. Members keep the existing path.
CREATE OR REPLACE FUNCTION public.events_occupied(p_tenant uuid,p_event uuid,p_now timestamptz)
RETURNS integer LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT count(*)::integer FROM public.event_rsvps r
  WHERE r.tenant_id=p_tenant AND r.event_id=p_event AND r.state='going'
    AND (public.events_still_admitted(r.sources,public.events_sources(p_tenant,p_event,r.user_id,p_now),p_now)
      OR (r.sources ? 'public' AND EXISTS (SELECT FROM public.event_public_pages p WHERE p.tenant_id=r.tenant_id AND p.event_id=r.event_id AND p.listed)))
$$;
--> statement-breakpoint
CREATE FUNCTION public.event_public_rsvp(p_handle text, p_slug text, p_state text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior jsonb; prior_events text := coalesce(current_setting('app.events_tenant', true), '');
  page public.bio_pages; ev public.events; target uuid; missing jsonb := '{"outcome":"not_found"}';
BEGIN
  IF actor IS NULL OR p_state IS NULL OR p_state NOT IN ('going', 'not_going') OR p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR public.valid_bio_handle(p_handle) IS NOT TRUE THEN RETURN missing; END IF;
  prior := public.bio_scope_clear(true);
  PERFORM set_config('app.bio_handle', p_handle, true);
  SELECT * INTO page FROM public.bio_pages WHERE handle = p_handle AND status = 'published';
  IF NOT FOUND THEN PERFORM public.bio_scope_restore(prior); RETURN missing; END IF;
  PERFORM set_config('app.events_tenant', page.tenant_id::text, true);
  SELECT p.event_id INTO target FROM public.event_public_pages p WHERE p.tenant_id = page.tenant_id AND p.slug = p_slug AND p.listed;
  IF target IS NOT NULL THEN
    SELECT * INTO ev FROM public.events e WHERE e.tenant_id = page.tenant_id AND e.id = target FOR UPDATE;
  END IF;
  IF target IS NULL OR ev.status <> 'published' OR ev.ends_at <= clock_timestamp() THEN
    PERFORM public.bio_scope_restore(prior); PERFORM set_config('app.events_tenant', prior_events, true); RETURN missing;
  END IF;
  IF p_state = 'going' AND ev.capacity IS NOT NULL
     AND NOT EXISTS (SELECT FROM public.event_rsvps r WHERE r.tenant_id = ev.tenant_id AND r.event_id = ev.id AND r.user_id = actor AND r.state = 'going')
     AND ev.capacity <= public.events_occupied(ev.tenant_id, ev.id, clock_timestamp()) THEN
    PERFORM public.bio_scope_restore(prior); PERFORM set_config('app.events_tenant', prior_events, true); RETURN '{"outcome":"full"}';
  END IF;
  INSERT INTO public.event_rsvps (tenant_id, event_id, user_id, state, sources)
    VALUES (ev.tenant_id, ev.id, actor, p_state, '{"public":{"epoch":"public","until":null}}'::jsonb)
    ON CONFLICT (tenant_id, event_id, user_id) DO UPDATE SET state = excluded.state, waitlisted_at = NULL,
      sources = CASE WHEN event_rsvps.sources ? 'public' OR event_rsvps.sources = '{}'::jsonb THEN excluded.sources ELSE event_rsvps.sources END,
      version = event_rsvps.version + 1, updated_at = clock_timestamp();
  PERFORM public.bio_scope_restore(prior); PERFORM set_config('app.events_tenant', prior_events, true);
  RETURN jsonb_build_object('outcome', 'ok', 'rsvp', p_state);
END $$;
REVOKE ALL ON FUNCTION public.event_public_rsvp(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_public_rsvp(text, text, text) TO harvest_app;
