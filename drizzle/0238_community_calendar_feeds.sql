ALTER TABLE "user_profiles" ADD COLUMN "community_calendar_hash" text;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "community_calendar_created_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "user_profiles_community_calendar_hash_idx" ON "user_profiles" USING btree ("community_calendar_hash") WHERE "user_profiles"."community_calendar_hash" is not null;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profile_community_calendar" CHECK (("user_profiles"."community_calendar_hash" is null and "user_profiles"."community_calendar_created_at" is null)
    or ("user_profiles"."community_calendar_hash" is not null and "user_profiles"."community_calendar_created_at" is not null and "user_profiles"."community_calendar_hash" ~ '^[0-9a-f]{64}$'));
--> statement-breakpoint
DO $$ BEGIN
  EXECUTE format($policy$CREATE POLICY community_calendar_feed_lookup ON public.user_profiles FOR SELECT TO %I
    USING (community_calendar_hash = nullif(current_setting('app.community_calendar_feed_hash', true), ''))$policy$, current_user);
END $$;
--> statement-breakpoint
-- The credential belongs to the account. Every event read rechecks current access in its own tenant and community.
CREATE FUNCTION public.community_calendar_feed_events(p_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor text;
  tenant uuid;
  result jsonb := '[]'::jsonb;
  previous_hash text := current_setting('app.community_calendar_feed_hash', true);
  previous_user text := current_setting('app.community_resolve_user', true);
  previous_community text := current_setting('app.community_definer_tenant', true);
  previous_events text := current_setting('app.events_tenant', true);
BEGIN
  IF p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  PERFORM set_config('app.community_calendar_feed_hash', p_hash, true);
  SELECT f.user_id INTO actor FROM public.user_profiles f WHERE f.community_calendar_hash = p_hash;
  PERFORM set_config('app.community_calendar_feed_hash', coalesce(previous_hash, ''), true);
  IF actor IS NULL THEN RETURN NULL; END IF;

  PERFORM set_config('app.community_resolve_user', actor, true);
  FOR tenant IN
    SELECT DISTINCT m.tenant_id FROM public.community_memberships m WHERE m.user_id = actor AND m.status = 'active'
  LOOP
    PERFORM set_config('app.events_tenant', tenant::text, true);
    PERFORM set_config('app.community_definer_tenant', tenant::text, true);
    result := result || (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'tenantId', e.tenant_id, 'title', e.title, 'startsAt', e.starts_at, 'endsAt', e.ends_at,
        'updatedAt', e.updated_at, 'version', e.version, 'status', e.status
      ) ORDER BY e.starts_at, e.id), '[]'::jsonb)
      FROM public.events e
      WHERE e.tenant_id = tenant AND e.published_at IS NOT NULL AND e.status IN ('published', 'cancelled')
        AND EXISTS (
          SELECT FROM public.community_event_links l
          JOIN public.communities c ON c.tenant_id = l.tenant_id AND c.id = l.community_id AND c.status = 'published'
          WHERE l.tenant_id = tenant AND l.event_id = e.id
            AND public.community_user_can_read(tenant, c.id, actor)
        )
    );
  END LOOP;
  PERFORM set_config('app.events_tenant', coalesce(previous_events, ''), true);
  PERFORM set_config('app.community_definer_tenant', coalesce(previous_community, ''), true);
  PERFORM set_config('app.community_resolve_user', coalesce(previous_user, ''), true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.community_calendar_feed_events(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_calendar_feed_events(text) TO harvest_app;
--> statement-breakpoint
DO $$ DECLARE definition text; patched text;
  anchor constant text := $anchor$  LOOP
    IF pg_catalog.jsonb_array_length(section) > cap$anchor$;
  sections constant text := $sections$    UNION ALL
    SELECT 'communityCalendarFeeds', coalesce(jsonb_agg(jsonb_build_object('createdAt', f.community_calendar_created_at)), '[]')
    FROM public.user_profiles f WHERE f.user_id = actor AND f.community_calendar_created_at IS NOT NULL
$sections$;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, anchor, sections || anchor);
  IF pg_catalog.length(patched) - pg_catalog.length(definition) <> pg_catalog.length(sections) THEN
    RAISE EXCEPTION 'account_export: expected one section insertion point';
  END IF;
  EXECUTE patched;
END $$;

--> statement-breakpoint
-- Leave no owner-policy flag active when shared definers switch scopes.
DO $$
DECLARE item record; definition text; patched text;
  anchor constant text := $anchor$'app.social_feed_hash'$anchor$;
  addition constant text := $flag$,'app.community_calendar_feed_hash'$flag$;
BEGIN
  FOR item IN SELECT unnest(ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()']) AS signature LOOP
    definition := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(definition, anchor, anchor || addition);
    IF pg_catalog.length(patched) - pg_catalog.length(definition) <> pg_catalog.length(addition) THEN
      RAISE EXCEPTION 'expected one scope reset insertion point in %', item.signature;
    END IF;
    EXECUTE patched;
  END LOOP;
END $$;
