-- A file stays with the ministry. When its uploader's membership goes (account deletion, removal, leaving) only owner_id is emptied: the link had no
-- deletion rule, so anyone who had ever uploaded a file could not be removed, leave or delete their account. A file with no owner is nobody's own:
-- every "own file" test is an equality with the signed-in person, and no row policy reads owner_id.
ALTER TABLE "files" DROP CONSTRAINT "files_tenant_id_owner_id_workspace_members_tenant_id_user_id_fk";--> statement-breakpoint
ALTER TABLE "files" ALTER COLUMN "owner_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_tenant_id_owner_id_workspace_members_tenant_id_user_id_fk" FOREIGN KEY ("tenant_id","owner_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE SET NULL ("owner_id") ON UPDATE no action;--> statement-breakpoint
-- A retired social upload is frozen, but it must still let go of a departing owner. Only the database's own emptying is let through, never the application's.
CREATE OR REPLACE FUNCTION public.guard_social_upload_limits() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE unfinished int; bytes bigint;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF current_user = 'harvest_app' AND (OLD.social_upload OR NEW.social_upload) AND
       (NEW.tenant_id,NEW.id,NEW.key,NEW.size,NEW.mime,NEW.checksum,NEW.social_upload,NEW.created_at,NEW.social_retired_at)
       IS DISTINCT FROM
       (OLD.tenant_id,OLD.id,OLD.key,OLD.size,OLD.mime,OLD.checksum,OLD.social_upload,OLD.created_at,OLD.social_retired_at) THEN
      RAISE EXCEPTION 'social upload identity is immutable';
    END IF;
    IF OLD.social_retired_at IS NOT NULL AND NEW IS DISTINCT FROM OLD
       AND NOT (current_user <> 'harvest_app' AND NEW.owner_id IS NULL AND pg_catalog.to_jsonb(NEW) - 'owner_id' = pg_catalog.to_jsonb(OLD) - 'owner_id') THEN
      RAISE EXCEPTION 'social upload is retired';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT NEW.social_upload THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('social-upload:' || NEW.tenant_id::text, 0));
  SELECT count(*) FILTER (WHERE status IN ('pending','uploaded') AND social_retired_at IS NULL), coalesce(sum(size),0)
    INTO unfinished, bytes FROM public.files WHERE tenant_id = NEW.tenant_id AND social_upload;
  IF NEW.status IN ('pending','uploaded') AND unfinished >= TG_ARGV[0]::int THEN
    RAISE EXCEPTION 'SOCIAL_UPLOAD_UNFINISHED_LIMIT' USING ERRCODE = '23514'; END IF;
  IF bytes + NEW.size > TG_ARGV[1]::bigint THEN
    RAISE EXCEPTION 'SOCIAL_UPLOAD_MINISTRY_LIMIT' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
-- Download my data: the profile's country, the person's own Home pins and collapsed groups, and what they wrote in live streams. A prayer request is
-- stored sealed; the web layer opens it for its own author, as it does for the hosts.
DO $$ BEGIN
  EXECUTE format($policy$CREATE POLICY export_own_live ON public.community_live_comments FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND author_id = nullif(current_setting('app.user_id', true), ''))$policy$, current_user);
  EXECUTE format($policy$CREATE POLICY export_own_live ON public.community_live_prayers FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND author_id = nullif(current_setting('app.user_id', true), ''))$policy$, current_user);
END $$;--> statement-breakpoint
DO $$ DECLARE definition text; patched text;
  account_anchor constant text := $anchor$'homeWelcomeClosedAt', p.personal_welcome_closed_at)$anchor$;
  account_fields constant text := $fields$'homeWelcomeClosedAt', p.personal_welcome_closed_at, 'country', p.country, 'homeFavorites', p.personal_favorites, 'homeCollapsedGroups', p.personal_collapsed_groups)$fields$;
  anchor constant text := $anchor$  LOOP
    IF pg_catalog.jsonb_array_length(section) > cap$anchor$;
  sections constant text := $sections$    UNION ALL
    SELECT 'liveComments', coalesce(jsonb_agg(x ORDER BY created_at, id), '[]') FROM (
      SELECT m.created_at, m.id, jsonb_build_object('community', c.name, 'eventId', m.event_id, 'text', m.body, 'state', m.state, 'createdAt', m.created_at) x
      FROM public.community_live_comments m LEFT JOIN public.communities c ON c.tenant_id = m.tenant_id AND c.id = m.community_id
      WHERE m.author_id = actor ORDER BY m.created_at, m.id LIMIT cap + 1) q
    UNION ALL
    SELECT 'livePrayers', coalesce(jsonb_agg(x ORDER BY created_at, id), '[]') FROM (
      SELECT p.created_at, p.id, jsonb_build_object('id', p.id, 'community', c.name, 'eventId', p.event_id, 'identity', p.identity, 'state', p.state,
        'offeredForWall', p.wall_opt_in, 'onWall', p.on_wall, 'createdAt', p.created_at, 'envelope', p.envelope) x
      FROM public.community_live_prayers p LEFT JOIN public.communities c ON c.tenant_id = p.tenant_id AND c.id = p.community_id
      WHERE p.author_id = actor ORDER BY p.created_at, p.id LIMIT cap + 1) q
$sections$;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, account_anchor, account_fields);
  IF pg_catalog.length(patched) - pg_catalog.length(definition) <> pg_catalog.length(account_fields) - pg_catalog.length(account_anchor) THEN
    RAISE EXCEPTION 'account_export: expected one account section';
  END IF;
  definition := patched;
  patched := pg_catalog.replace(definition, anchor, sections || anchor);
  IF pg_catalog.length(patched) - pg_catalog.length(definition) <> pg_catalog.length(sections) THEN
    RAISE EXCEPTION 'account_export: expected one section insertion point';
  END IF;
  EXECUTE patched;
END $$;
