ALTER TABLE "communities" ADD COLUMN "cover_file_id" uuid;--> statement-breakpoint
ALTER TABLE "communities" ADD CONSTRAINT "communities_cover_file_id_community_picture_files_id_fk" FOREIGN KEY ("cover_file_id") REFERENCES "public"."community_picture_files"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
-- The optional landscape cover of a community's member hero on phones (founder, 18 Dec 2026). It is a ready, unretired upload of the same community in
-- community_picture_files (the picture's own table, upload steps and staff-only policy), chosen through its own route. Like the picture, on insert and update.
CREATE FUNCTION public.community_cover_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.cover_file_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.cover_file_id IS NOT DISTINCT FROM OLD.cover_file_id THEN RETURN NEW; END IF;
  END IF;
  IF NOT EXISTS (
    SELECT FROM public.community_picture_files f WHERE f.id = NEW.cover_file_id AND f.tenant_id = NEW.tenant_id
      AND f.community_id = NEW.id AND f.status = 'ready' AND f.retired_at IS NULL) THEN
    RAISE EXCEPTION 'community cover must be a ready upload of this community' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER community_cover_guard BEFORE INSERT OR UPDATE OF cover_file_id ON public.communities
  FOR EACH ROW EXECUTE FUNCTION public.community_cover_guard();--> statement-breakpoint
-- The cover for a member of the community (the phone hero): the signed-in caller must be able to read the published community; then the ready, unretired
-- cover file of that same community is returned for the server's signed redirect, or null. The storage key never leaves the server. Anyone else gets null.
CREATE FUNCTION public.community_member_cover(p_slug text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); c record; result jsonb;
BEGIN
  IF actor IS NULL THEN RETURN NULL; END IF;
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.community_resolve_slug', coalesce(p_slug, ''), true);
  SELECT communities.tenant_id, communities.id, communities.cover_file_id, communities.status INTO c FROM public.communities WHERE communities.slug = p_slug;
  IF c.id IS NULL OR c.cover_file_id IS NULL OR c.status <> 'published' THEN PERFORM public.community_definer_reset(); RETURN NULL; END IF;
  PERFORM set_config('app.community_definer_tenant', c.tenant_id::text, true);
  IF NOT public.community_user_can_read(c.tenant_id, c.id, actor) THEN PERFORM public.community_definer_reset(); RETURN NULL; END IF;
  PERFORM set_config('app.community_picture_public', c.id::text, true);
  SELECT pg_catalog.jsonb_build_object('id', f.id, 'key', f.key, 'name', f.name, 'mime', f.mime) INTO result FROM public.community_picture_files f
    WHERE f.tenant_id = c.tenant_id AND f.community_id = c.id AND f.id = c.cover_file_id AND f.status = 'ready' AND f.retired_at IS NULL;
  PERFORM public.community_definer_reset();
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_member_cover(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.community_member_cover(text) TO harvest_app;
