CREATE TABLE "blog_team_photos" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"mime" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"file_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "blog_team_photos_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "blog_team_photos_shape" CHECK ("blog_team_photos"."mime" in ('image/jpeg', 'image/png', 'image/webp') and octet_length("blog_team_photos"."bytes") between 1 and 4194304)
);
--> statement-breakpoint
ALTER TABLE "blog_team_photos" ADD CONSTRAINT "blog_team_photos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blog_team_photos" ADD CONSTRAINT "blog_team_photos_campaign_fk" FOREIGN KEY ("tenant_id","campaign_id") REFERENCES "public"."campaigns"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blog_team_photos" ADD CONSTRAINT "blog_team_photos_file_fk" FOREIGN KEY ("tenant_id","file_id") REFERENCES "public"."files"("tenant_id","id") ON DELETE SET NULL ("file_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "blog_team_photos_trip_idx" ON "blog_team_photos" USING btree ("tenant_id","campaign_id","created_at");--> statement-breakpoint
CREATE INDEX "blog_team_photos_user_idx" ON "blog_team_photos" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "blog_team_photos_file_idx" ON "blog_team_photos" USING btree ("tenant_id","file_id");--> statement-breakpoint
-- Photos from the trip's team (0413). A person on a trip's team, member of the ministry or not, adds photos and sees and removes only their own, through the
-- functions below; staff who keep the website read them to choose. Nothing here is readable without signing in. Access ends with the team or the project.
ALTER TABLE public.blog_team_photos ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.blog_team_photos FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.blog_team_photos FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT ON public.blog_team_photos TO harvest_app;--> statement-breakpoint
GRANT UPDATE (file_id) ON public.blog_team_photos TO harvest_app;--> statement-breakpoint
CREATE POLICY blog_team_read ON public.blog_team_photos FOR SELECT TO harvest_app USING (public.blog_can(tenant_id));--> statement-breakpoint
CREATE POLICY blog_team_copy ON public.blog_team_photos FOR UPDATE TO harvest_app USING (public.blog_can(tenant_id)) WITH CHECK (public.blog_can(tenant_id));--> statement-breakpoint
CREATE POLICY blog_team_owner ON public.blog_team_photos TO CURRENT_USER
  USING (tenant_id = nullif(current_setting('app.blog_team', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.blog_team', true), '')::uuid);--> statement-breakpoint
CREATE POLICY blog_team_album ON public.blog_album_photos TO CURRENT_USER
  USING (tenant_id = nullif(current_setting('app.blog_team', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.blog_team', true), '')::uuid);--> statement-breakpoint
-- Whether the signed-in person is on this trip's team now. It leaves the caller's scope open for that one ministry; blog_team_leave closes it.
CREATE FUNCTION public.blog_team_enter(p_tenant uuid, p_campaign uuid) RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); today date;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR p_campaign IS NULL THEN RETURN false; END IF;
  PERFORM public.serving_enter(p_tenant, false);
  PERFORM set_config('app.blog_report', p_tenant::text, true);
  PERFORM set_config('app.blog_team', p_tenant::text, true);
  today := public.serving_today(p_tenant);
  RETURN EXISTS (SELECT FROM public.users u WHERE u.id = actor)
    AND EXISTS (SELECT FROM public.campaigns c WHERE c.tenant_id = p_tenant AND c.id = p_campaign AND c.type = 'mission_trip' AND c.archived_at IS NULL)
    AND EXISTS (SELECT FROM public.volunteers v JOIN public.volunteer_roles r ON r.tenant_id = v.tenant_id AND r.id = v.role_id
      WHERE v.tenant_id = p_tenant AND r.campaign_id = p_campaign AND NOT r.archived AND (v.user_id = actor OR v.account_id = actor)
        AND (v.end_date IS NULL OR (v.end_date >= today AND v.end_date >= v.start_date)));
END $$;--> statement-breakpoint
CREATE FUNCTION public.blog_team_leave(p_previous text) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM set_config('app.blog_report', '', true);
  PERFORM set_config('app.blog_team', '', true);
  PERFORM public.serving_exit(p_previous);
END $$;--> statement-breakpoint
-- The trips the signed-in person is on the team of, with how many photos they have added to each.
CREATE FUNCTION public.blog_team_trips() RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); previous text := current_setting('app.tenant_id', true);
  prior jsonb; tenant uuid; trip uuid; trips uuid[]; result jsonb := '[]';
BEGIN
  prior := public.blog_scope_clear(); PERFORM public.account_self_reset(); PERFORM set_config('app.user_id', coalesce(actor, ''), true);
  IF actor IS NOT NULL THEN
    FOR tenant IN SELECT DISTINCT v.tenant_id FROM public.volunteers v WHERE v.user_id = actor OR v.account_id = actor ORDER BY 1 LOOP
      -- The ministry's trips are listed first and then checked one by one, each in its own open and close.
      PERFORM public.serving_enter(tenant, false);
      PERFORM set_config('app.blog_report', tenant::text, true);
      trips := ARRAY(SELECT c.id FROM public.campaigns c WHERE c.tenant_id = tenant AND c.type = 'mission_trip' AND c.archived_at IS NULL ORDER BY c.name, c.id);
      PERFORM public.blog_team_leave(previous);
      FOREACH trip IN ARRAY trips LOOP
        IF public.blog_team_enter(tenant, trip) THEN
          result := result || (SELECT jsonb_build_array(jsonb_build_object('ministryId', tenant, 'ministryName', w.name, 'campaignId', trip, 'name', c.name,
              'photos', (SELECT count(*) FROM public.blog_team_photos p WHERE p.tenant_id = tenant AND p.campaign_id = trip AND p.user_id = actor)))
            FROM public.campaigns c JOIN public.workspaces w ON w.tenant_id = c.tenant_id WHERE c.tenant_id = tenant AND c.id = trip);
        END IF;
        PERFORM public.blog_team_leave(previous);
      END LOOP;
    END LOOP;
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN result;
END $$;--> statement-breakpoint
-- One trip's album as the person sees it: only their own photos. NULL for anyone not on the team.
CREATE FUNCTION public.blog_team_mine(p_tenant uuid, p_campaign uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); previous text := current_setting('app.tenant_id', true); prior jsonb; result jsonb;
BEGIN
  prior := public.blog_scope_clear(); PERFORM public.account_self_reset(); PERFORM set_config('app.user_id', coalesce(actor, ''), true);
  IF public.blog_team_enter(p_tenant, p_campaign) THEN
    SELECT jsonb_build_object('name', c.name, 'ministryName', w.name, 'photos', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id) ORDER BY p.created_at, p.id), '[]')
        FROM public.blog_team_photos p WHERE p.tenant_id = p_tenant AND p.campaign_id = p_campaign AND p.user_id = actor))
      INTO result FROM public.campaigns c JOIN public.workspaces w ON w.tenant_id = c.tenant_id WHERE c.tenant_id = p_tenant AND c.id = p_campaign;
  END IF;
  PERFORM public.blog_team_leave(previous);
  PERFORM public.blog_scope_restore(prior);
  RETURN result;
END $$;--> statement-breakpoint
-- Adds one photo: NULL for anyone not on the team; 40 a person and 300 a trip.
CREATE FUNCTION public.blog_team_add(p_tenant uuid, p_campaign uuid, p_mime text, p_bytes bytea) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); previous text := current_setting('app.tenant_id', true); prior jsonb; made uuid;
BEGIN
  prior := public.blog_scope_clear(); PERFORM public.account_self_reset(); PERFORM set_config('app.user_id', coalesce(actor, ''), true);
  IF public.blog_team_enter(p_tenant, p_campaign) THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('blog_team:' || p_campaign::text, 0));
    IF (SELECT count(*) FROM public.blog_team_photos p WHERE p.tenant_id = p_tenant AND p.campaign_id = p_campaign AND p.user_id = actor) >= 40
      OR (SELECT count(*) FROM public.blog_team_photos p WHERE p.tenant_id = p_tenant AND p.campaign_id = p_campaign) >= 300 THEN
      RAISE EXCEPTION 'team_limit' USING ERRCODE = 'P0001';
    END IF;
    INSERT INTO public.blog_team_photos (tenant_id, campaign_id, user_id, mime, bytes) VALUES (p_tenant, p_campaign, actor, p_mime, p_bytes) RETURNING id INTO made;
  END IF;
  PERFORM public.blog_team_leave(previous);
  PERFORM public.blog_scope_restore(prior);
  RETURN made;
END $$;--> statement-breakpoint
CREATE FUNCTION public.blog_team_photo(p_tenant uuid, p_campaign uuid, p_id uuid) RETURNS TABLE(mime text, bytes bytea) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); previous text := current_setting('app.tenant_id', true); prior jsonb;
BEGIN
  prior := public.blog_scope_clear(); PERFORM public.account_self_reset(); PERFORM set_config('app.user_id', coalesce(actor, ''), true);
  IF public.blog_team_enter(p_tenant, p_campaign) THEN
    RETURN QUERY SELECT p.mime, p.bytes FROM public.blog_team_photos p WHERE p.tenant_id = p_tenant AND p.campaign_id = p_campaign AND p.id = p_id AND p.user_id = actor;
  END IF;
  PERFORM public.blog_team_leave(previous);
  PERFORM public.blog_scope_restore(prior);
END $$;--> statement-breakpoint
-- Removes the person's own photo, and takes its copy out of any report it was put in.
CREATE FUNCTION public.blog_team_remove(p_tenant uuid, p_campaign uuid, p_id uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); previous text := current_setting('app.tenant_id', true); prior jsonb; gone record; done boolean := false;
BEGIN
  prior := public.blog_scope_clear(); PERFORM public.account_self_reset(); PERFORM set_config('app.user_id', coalesce(actor, ''), true);
  IF public.blog_team_enter(p_tenant, p_campaign) THEN
    DELETE FROM public.blog_team_photos p WHERE p.tenant_id = p_tenant AND p.campaign_id = p_campaign AND p.id = p_id AND p.user_id = actor RETURNING p.file_id INTO gone;
    done := FOUND;
    IF done AND gone.file_id IS NOT NULL THEN
      DELETE FROM public.blog_album_photos a WHERE a.tenant_id = p_tenant AND a.file_id = gone.file_id;
    END IF;
  END IF;
  PERFORM public.blog_team_leave(previous);
  PERFORM public.blog_scope_restore(prior);
  RETURN done;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.blog_team_enter(uuid, uuid), public.blog_team_leave(text), public.blog_team_trips(), public.blog_team_mine(uuid, uuid),
  public.blog_team_add(uuid, uuid, text, bytea), public.blog_team_photo(uuid, uuid, uuid), public.blog_team_remove(uuid, uuid, uuid) FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.blog_team_trips(), public.blog_team_mine(uuid, uuid), public.blog_team_add(uuid, uuid, text, bytea),
  public.blog_team_photo(uuid, uuid, uuid), public.blog_team_remove(uuid, uuid, uuid) TO harvest_app;--> statement-breakpoint
-- The new flag is blanked by every scope reset, like every other flag an owner-role policy reads.
DO $$ DECLARE fn text; def text; anchor constant text := quote_literal('app.blog_report') || ',';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, anchor, '')) <> length(anchor) OR position('app.blog_team' IN def) > 0 THEN
      RAISE EXCEPTION 'trip photos: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, anchor, anchor || quote_literal('app.blog_team') || ',');
  END LOOP;
END $$;--> statement-breakpoint
-- A person's trip photos are part of Download my data and go with their account.
DO $$
DECLARE definition text; patched text;
  live constant text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$;
BEGIN
  EXECUTE format($p$CREATE POLICY account_erase_own ON public.blog_team_photos TO %I USING (user_id = nullif(current_setting('app.user_id', true), '') AND %s)$p$, current_user, live);
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.blog_team_photos FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND user_id = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, $a$SELECT 'personalPins',$a$, $s$SELECT 'tripPhotos', coalesce(jsonb_agg(jsonb_build_object('ministryId', p.tenant_id, 'projectId', p.campaign_id, 'addedAt', p.created_at, 'bytes', octet_length(p.bytes))), '[]') FROM public.blog_team_photos p WHERE p.user_id = actor
    UNION ALL SELECT 'personalPins',$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing trip photo export anchor'; END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $s$DELETE FROM public.blog_team_photos WHERE user_id = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing trip photo deletion anchor'; END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
SELECT public.account_guard_table('public.blog_team_photos', 'user_id');
