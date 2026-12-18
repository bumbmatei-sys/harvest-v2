CREATE TABLE "event_public_pages" (
	"tenant_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"listed" boolean DEFAULT false NOT NULL,
	"online" boolean DEFAULT false NOT NULL,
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
CREATE FUNCTION public.event_public_page_set(p_tenant uuid, p_event uuid, p_listed boolean, p_online boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior text := coalesce(current_setting('app.events_tenant', true), '');
  ev public.events; base text; page public.event_public_pages; missing jsonb := '{"outcome":"not_found"}';
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR p_event IS NULL OR p_listed IS NULL OR p_online IS NULL THEN RETURN missing; END IF;
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  IF NOT public.events_is_manager(p_tenant, actor) THEN
    PERFORM set_config('app.events_tenant', prior, true); RETURN missing;
  END IF;
  SELECT * INTO ev FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event FOR UPDATE;
  IF NOT FOUND THEN PERFORM set_config('app.events_tenant', prior, true); RETURN missing; END IF;
  base := trim(BOTH '-' FROM left(regexp_replace(lower(ev.title), '[^a-z0-9]+', '-', 'g'), 60));
  IF base = '' THEN base := 'event'; END IF;
  INSERT INTO public.event_public_pages (tenant_id, event_id, slug, listed, online)
    VALUES (p_tenant, p_event, base || '-' || left(replace(p_event::text, '-', ''), 6), p_listed, p_online)
    ON CONFLICT (tenant_id, event_id) DO UPDATE SET listed = excluded.listed, online = excluded.online, updated_at = now()
    RETURNING * INTO page;
  PERFORM set_config('app.events_tenant', prior, true);
  RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('listed', page.listed, 'online', page.online, 'slug', page.slug));
END $$;
REVOKE ALL ON FUNCTION public.event_public_page_set(uuid, uuid, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_public_page_set(uuid, uuid, boolean, boolean) TO harvest_app;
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
  RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('listed', coalesce(page.listed, false), 'online', coalesce(page.online, false), 'slug', page.slug));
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
          'timeZone', q.time_zone, 'online', q.online, 'location', CASE WHEN q.online THEN NULL ELSE q.location END, 'capacity', q.capacity, 'going', q.going)
        ORDER BY q.starts_at, q.slug), '[]'::jsonb) INTO result
      FROM (SELECT p.slug, e.title, e.description, e.starts_at, e.ends_at, e.time_zone, p.online, e.location, e.capacity,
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
CREATE POLICY ministry_give_list ON public.fundraising_pages FOR SELECT TO CURRENT_USER
  USING (tenant_id = nullif(current_setting('app.bio_tenant', true), '')::uuid);
CREATE FUNCTION public.ministry_public_give_pages(p_handle text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.give_scope_clear(); page public.bio_pages; slugs text[]; one text; view jsonb; result jsonb;
BEGIN
  IF public.valid_bio_handle(p_handle) IS TRUE THEN
    PERFORM set_config('app.bio_handle', p_handle, true);
    SELECT * INTO page FROM public.bio_pages WHERE handle = p_handle AND status = 'published';
    IF FOUND THEN
      PERFORM set_config('app.bio_tenant', page.tenant_id::text, true);
      SELECT coalesce(array_agg(p.slug ORDER BY p.updated_at DESC, p.slug), '{}') INTO slugs FROM (
        SELECT f.slug, f.updated_at FROM public.fundraising_pages f WHERE f.tenant_id = page.tenant_id LIMIT 20) p;
      PERFORM set_config('app.bio_tenant', '', true);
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
-- RSVP for any signed-in visitor on an event the ministry lists publicly. The admission of an RSVP is a "source" (events_sources); listing adds one constant
-- source while the event is listed and published, so every existing rule applies unchanged to a visitor's row: capacity and waitlist, the visitor's own
-- row only, roster for managers only, account export and erasure. An unlisted or draft event gives a visitor no source (RSVP refused), and a row stops
-- counting when the event is unlisted. Body is that of 0059 plus the last branch.
CREATE OR REPLACE FUNCTION public.events_sources(p_tenant uuid,p_event uuid,p_user text,p_now timestamptz,p_unmuted boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(jsonb_object_agg(link_id || ':' || grant_key,
    jsonb_build_object('epoch', epoch, 'until', valid_until)), '{}'::jsonb)
  FROM (
    SELECT (l.id::text || ':' || c.event_publication_epoch::text) AS link_id,'staff'::text AS grant_key,m.event_access_epoch AS epoch,NULL::timestamptz AS valid_until
    FROM public.community_event_links l
    JOIN public.communities c ON c.tenant_id=l.tenant_id AND c.id=l.community_id AND c.status='published'
    JOIN public.community_memberships m ON m.tenant_id=l.tenant_id AND m.community_id=l.community_id
      AND m.user_id=p_user AND (NOT p_unmuted OR NOT m.notifications_muted) AND m.status='active' AND m.role IN ('owner','admin','moderator','contributor')
    WHERE l.tenant_id=p_tenant AND l.event_id=p_event
    UNION ALL
    SELECT l.id::text || ':' || c.event_publication_epoch::text,e.id::text,m.event_access_epoch,e.valid_until
    FROM public.community_event_links l
    JOIN public.communities c ON c.tenant_id=l.tenant_id AND c.id=l.community_id AND c.status='published'
    JOIN public.community_memberships m ON m.tenant_id=l.tenant_id AND m.community_id=l.community_id
      AND m.user_id=p_user AND (NOT p_unmuted OR NOT m.notifications_muted) AND m.status='active'
    JOIN public.entitlements e ON e.tenant_id=l.tenant_id AND e.resource_type='community'
      AND e.resource_id=l.community_id AND e.user_id=p_user AND e.revoked_at IS NULL
      AND e.valid_from<=p_now AND (e.valid_until IS NULL OR e.valid_until>p_now)
    WHERE l.tenant_id=p_tenant AND l.event_id=p_event
    UNION ALL
    SELECT 'public:' || pp.slug,'visitor'::text,'00000000-0000-0000-0000-000000000000'::uuid,NULL::timestamptz
    FROM public.event_public_pages pp JOIN public.events ev ON ev.tenant_id=pp.tenant_id AND ev.id=pp.event_id
    WHERE pp.tenant_id=p_tenant AND pp.event_id=p_event AND pp.listed AND ev.status='published' AND p_user IS NOT NULL
  ) sources
$$;
