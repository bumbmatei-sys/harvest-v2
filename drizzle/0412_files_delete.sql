-- Delete a file in Files (founder, 26 December 2026). The row stays as 'deleted': access stops at once, it stops counting toward storage, and the
-- clean-up job erases the stored object 30 days after deleted_at and then sets erased_at.
ALTER TABLE public.files DROP CONSTRAINT files_status;--> statement-breakpoint
ALTER TABLE public.files ADD CONSTRAINT files_status CHECK (status IN ('pending', 'uploaded', 'quarantined', 'ready', 'sample', 'deleted'));--> statement-breakpoint
ALTER TABLE public.files ADD COLUMN deleted_at timestamptz;--> statement-breakpoint
ALTER TABLE public.files ADD COLUMN erased_at timestamptz;--> statement-breakpoint
ALTER TABLE public.files ADD CONSTRAINT files_deleted_state CHECK ((status = 'deleted') = (deleted_at IS NOT NULL) AND (erased_at IS NULL OR status = 'deleted'));--> statement-breakpoint
-- Deleted is final: nothing (a late scan result, a retried upload) brings the file back.
CREATE FUNCTION public.files_stay_deleted() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF OLD.status = 'deleted' AND NEW.status <> 'deleted' THEN RAISE EXCEPTION 'FILE_DELETED' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER files_stay_deleted BEFORE UPDATE OF status ON public.files FOR EACH ROW EXECUTE FUNCTION public.files_stay_deleted();--> statement-breakpoint
-- Where a file is used is read for the whole ministry, whatever the person deleting may open themselves.
DO $$ DECLARE held text; BEGIN
  FOREACH held IN ARRAY ARRAY['files','catalog_items','catalog_files','catalog_lessons','catalog_lesson_attachments','catalog_landings','entitlements','blog_posts','blog_album_photos',
    'ministry_profiles','ministry_profile_fields','bio_pages','newsletter_campaigns','newsletter_campaign_revisions','newsletter_template_revisions','campaigns','campaign_links',
    'services','service_parts','service_shared_parts','docs','doc_attachments','doc_pages','social_drafts','social_posts','social_auto_dm_rules','social_inbox_replies'] LOOP
    EXECUTE format('CREATE POLICY file_uses_read ON public.%I FOR SELECT TO %I USING (current_setting(''app.file_uses'', true) = ''on'' AND tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', held, current_user);
  END LOOP;
  EXECUTE format('CREATE POLICY file_uses_album ON public.blog_album_photos FOR DELETE TO %I USING (current_setting(''app.file_uses'', true) = ''on'' AND tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', current_user);
  EXECUTE format('CREATE POLICY file_uses_attachment ON public.catalog_lesson_attachments FOR DELETE TO %I USING (current_setting(''app.file_uses'', true) = ''on'' AND tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', current_user);
  EXECUTE format('CREATE POLICY file_uses_product_file ON public.catalog_files FOR DELETE TO %I USING (current_setting(''app.file_uses'', true) = ''on'' AND tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', current_user);
  EXECUTE format('CREATE POLICY file_uses_item ON public.catalog_items FOR UPDATE TO %I USING (current_setting(''app.file_uses'', true) = ''on'' AND tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', current_user);
  EXECUTE format('CREATE POLICY file_uses_landing ON public.catalog_landings FOR UPDATE TO %I USING (current_setting(''app.file_uses'', true) = ''on'' AND tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', current_user);
  EXECUTE format('CREATE POLICY file_uses_profile ON public.ministry_profile_fields FOR DELETE TO %I USING (current_setting(''app.file_uses'', true) = ''on'' AND tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', current_user);
END $$;--> statement-breakpoint
-- One row per place; holders is how many people have a product or course that uses the file (0 elsewhere). Members of the current ministry only.
CREATE FUNCTION public.file_uses(p_file uuid) RETURNS TABLE (kind text, name text, holders integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE ministry uuid := nullif(current_setting('app.tenant_id', true), '')::uuid; needle text := p_file::text;
  prior text := coalesce(current_setting('app.file_uses', true), '');
BEGIN
  IF ministry IS NULL OR NOT EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = ministry AND m.user_id = current_setting('app.user_id', true)) THEN RETURN; END IF;
  PERFORM pg_catalog.set_config('app.file_uses', 'on', true);
  RETURN QUERY
  WITH items AS (
    SELECT i.id, i.kind, i.title, NULL::text AS lesson FROM public.catalog_items i WHERE i.tenant_id = ministry AND i.cover_file_id = p_file
    UNION SELECT i.id, i.kind, i.title, NULL FROM public.catalog_files f JOIN public.catalog_items i ON i.tenant_id = f.tenant_id AND i.id = f.item_id WHERE f.tenant_id = ministry AND f.file_id = p_file
    UNION SELECT i.id, i.kind, i.title, l.title FROM public.catalog_lesson_attachments a JOIN public.catalog_items i ON i.tenant_id = a.tenant_id AND i.id = a.item_id
      JOIN public.catalog_lessons l ON l.tenant_id = a.tenant_id AND l.id = a.lesson_id WHERE a.tenant_id = ministry AND a.file_id = p_file
    UNION SELECT i.id, i.kind, i.title, NULL FROM public.catalog_landings p JOIN public.catalog_items i ON i.tenant_id = p.tenant_id AND i.id = p.item_id
      WHERE p.tenant_id = ministry AND (p.about_photo_id = p_file OR p.sample_source_id = p_file OR p_file = ANY (p.sample_file_ids))
  )
  SELECT CASE WHEN x.lesson IS NOT NULL THEN 'lesson' WHEN x.kind = 'course' THEN 'course' ELSE 'product' END, coalesce(x.lesson, x.title),
    (SELECT count(DISTINCT e.user_id)::integer FROM public.entitlements e WHERE e.tenant_id = ministry AND e.catalog_item_id IN (SELECT y.id FROM items y)
      AND e.revoked_at IS NULL AND e.valid_from <= now() AND (e.valid_until IS NULL OR e.valid_until > now()))
    FROM items x
  UNION ALL SELECT 'article', p.title, 0 FROM public.blog_posts p WHERE p.tenant_id = ministry
    AND (p.cover_file_id = p_file OR p.share_file_id = p_file OR p_file = ANY (p.image_ids)
      OR EXISTS (SELECT FROM public.blog_album_photos a WHERE a.tenant_id = ministry AND a.post_id = p.id AND a.file_id = p_file))
  UNION ALL SELECT 'public_page', '', 0 WHERE EXISTS (SELECT FROM public.ministry_profiles m WHERE m.tenant_id = ministry AND strpos(m.published::text, needle) > 0)
    OR EXISTS (SELECT FROM public.ministry_profile_fields m WHERE m.tenant_id = ministry AND strpos(m.value::text, needle) > 0)
  UNION ALL SELECT 'link_page', '', 0 WHERE EXISTS (SELECT FROM public.bio_pages b WHERE b.tenant_id = ministry AND (strpos(b.draft::text, needle) > 0 OR strpos(coalesce(b.published::text, ''), needle) > 0))
  UNION ALL SELECT 'newsletter', c.name, 0 FROM public.newsletter_campaigns c WHERE c.tenant_id = ministry
    AND EXISTS (SELECT FROM public.newsletter_campaign_revisions r WHERE r.tenant_id = ministry AND r.campaign_id = c.id AND strpos(r.content::text, needle) > 0)
  UNION ALL SELECT 'newsletter', '', 0 WHERE EXISTS (SELECT FROM public.newsletter_template_revisions r WHERE r.tenant_id = ministry AND strpos(r.content::text, needle) > 0)
  UNION ALL SELECT 'project', c.name, 0 FROM public.campaigns c WHERE c.tenant_id = ministry
    AND EXISTS (SELECT FROM public.campaign_links l WHERE l.tenant_id = ministry AND l.campaign_id = c.id AND l.file_id = p_file)
  UNION ALL SELECT 'service', s.title, 0 FROM public.services s WHERE s.tenant_id = ministry
    AND (EXISTS (SELECT FROM public.service_parts p WHERE p.tenant_id = ministry AND p.service_id = s.id AND p.file_id = p_file)
      OR EXISTS (SELECT FROM public.service_shared_parts p WHERE p.tenant_id = ministry AND p.service_id = s.id AND p.file_id = p_file))
  UNION ALL SELECT CASE WHEN d.visibility = 'private' AND d.owner_id IS DISTINCT FROM current_setting('app.user_id', true) THEN 'private_doc' ELSE 'doc' END,
      CASE WHEN d.visibility = 'private' AND d.owner_id IS DISTINCT FROM current_setting('app.user_id', true) THEN '' ELSE d.title END, 0
    FROM public.docs d WHERE d.tenant_id = ministry
    AND (EXISTS (SELECT FROM public.doc_attachments a WHERE a.tenant_id = ministry AND a.doc_id = d.id AND a.file_id = p_file)
      OR EXISTS (SELECT FROM public.doc_pages g WHERE g.tenant_id = ministry AND g.doc_id = d.id AND g.style ->> 'coverFileId' = needle))
  UNION ALL SELECT 'post', '', 0 WHERE EXISTS (SELECT FROM public.social_drafts s WHERE s.tenant_id = ministry AND strpos(s.document::text, needle) > 0)
    OR EXISTS (SELECT FROM public.social_posts s WHERE s.tenant_id = ministry AND s.published_at IS NULL AND strpos(coalesce(s.delivery::text, '') || s.media::text, needle) > 0)
  UNION ALL SELECT 'auto_reply', '', 0 WHERE EXISTS (SELECT FROM public.social_auto_dm_rules r WHERE r.tenant_id = ministry AND strpos(r.rule::text, needle) > 0)
  UNION ALL SELECT 'reply', '', 0 WHERE EXISTS (SELECT FROM public.social_inbox_replies r WHERE r.tenant_id = ministry AND r.file_id = p_file AND r.state IN ('queued', 'leased', 'dispatching', 'unknown'));
  PERFORM pg_catalog.set_config('app.file_uses', prior, true);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.file_uses(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.file_uses(uuid) TO harvest_app;--> statement-breakpoint
-- An article's album simply no longer has the photo, and the public page no longer has it as its logo or cover.
CREATE FUNCTION public.file_leave_albums() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := coalesce(current_setting('app.file_uses', true), '');
BEGIN
  PERFORM pg_catalog.set_config('app.file_uses', 'on', true);
  DELETE FROM public.blog_album_photos a WHERE a.tenant_id = NEW.tenant_id AND a.file_id = NEW.id;
  -- Courses and products lose the file, so they can still be saved. The version moves on, so an open editor reloads instead of sending it back.
  -- (A product or course people already have refuses the delete before this.)
  UPDATE public.catalog_items i SET cover_file_id = CASE WHEN i.cover_file_id = NEW.id THEN NULL ELSE i.cover_file_id END, version = i.version + 1, updated_at = now()
    WHERE i.tenant_id = NEW.tenant_id AND (i.cover_file_id = NEW.id
      OR i.id IN (SELECT a.item_id FROM public.catalog_lesson_attachments a WHERE a.tenant_id = NEW.tenant_id AND a.file_id = NEW.id)
      OR i.id IN (SELECT f.item_id FROM public.catalog_files f WHERE f.tenant_id = NEW.tenant_id AND f.file_id = NEW.id));
  DELETE FROM public.catalog_lesson_attachments a WHERE a.tenant_id = NEW.tenant_id AND a.file_id = NEW.id;
  DELETE FROM public.catalog_files f WHERE f.tenant_id = NEW.tenant_id AND f.file_id = NEW.id;
  UPDATE public.catalog_landings l SET about_photo_id = CASE WHEN l.about_photo_id = NEW.id THEN NULL ELSE l.about_photo_id END,
      sample_file_ids = array_remove(l.sample_file_ids, NEW.id)
    WHERE l.tenant_id = NEW.tenant_id AND (l.about_photo_id = NEW.id OR NEW.id = ANY (l.sample_file_ids));
  DELETE FROM public.ministry_profile_fields p WHERE p.tenant_id = NEW.tenant_id AND p.field IN ('logo', 'cover') AND p.value #>> '{}' = NEW.id::text;
  PERFORM pg_catalog.set_config('app.file_uses', prior, true);
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER files_leave_albums AFTER UPDATE OF status ON public.files FOR EACH ROW WHEN (NEW.status = 'deleted' AND OLD.status <> 'deleted') EXECUTE FUNCTION public.file_leave_albums();--> statement-breakpoint
REVOKE ALL ON FUNCTION public.file_leave_albums() FROM PUBLIC, harvest_app;--> statement-breakpoint
-- A picture address of a deleted file answers with a plain placeholder. The function says only that a picture with this id was deleted.
DO $$ BEGIN
  EXECUTE format('CREATE POLICY file_gone_read ON public.files FOR SELECT TO %I USING (id = nullif(current_setting(''app.file_gone'', true), '''')::uuid)', current_user);
END $$;--> statement-breakpoint
CREATE FUNCTION public.file_is_deleted(p_file uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := coalesce(current_setting('app.file_gone', true), ''); gone boolean;
BEGIN
  PERFORM pg_catalog.set_config('app.file_gone', p_file::text, true);
  SELECT EXISTS (SELECT FROM public.files f WHERE f.id = p_file AND f.status = 'deleted' AND f.mime LIKE 'image/%') INTO gone;
  PERFORM pg_catalog.set_config('app.file_gone', prior, true);
  RETURN gone;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.file_is_deleted(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.file_is_deleted(uuid) TO harvest_app;--> statement-breakpoint
-- Deleted files stop counting at once, in the storage guard and in the plan's storage meter.
DO $$
DECLARE body text := pg_catalog.pg_get_functiondef('public.storage_objects()'::regprocedure); anchor constant text := 'ELSE true END';
BEGIN
  IF pg_catalog.strpos(body, anchor) = 0 THEN RAISE EXCEPTION 'storage_objects anchor missing'; END IF;
  EXECUTE pg_catalog.replace(body, 'CASE WHEN o.status = ''pending''', 'CASE WHEN o.status = ''deleted'' THEN false WHEN o.status = ''pending''');
END $$;--> statement-breakpoint
DO $$
DECLARE body text := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'ministry_plan_count'));
  anchor constant text := 'FROM public.files WHERE tenant_id = p_tenant;';
BEGIN
  IF pg_catalog.strpos(body, anchor) = 0 THEN RAISE EXCEPTION 'ministry_plan_count anchor missing'; END IF;
  EXECUTE pg_catalog.replace(body, anchor, 'FROM public.files WHERE tenant_id = p_tenant AND status <> ''deleted'';');
END $$;
--> statement-breakpoint
-- The new flags are cleared by every scope reset, like the other definer flags.
DO $$ DECLARE fn text; def text; anchor constant text := quote_literal('app.access_target') || ',';
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    IF length(def) - length(replace(def, anchor, '')) <> length(anchor) OR position('app.file_uses' IN def) > 0 THEN
      RAISE EXCEPTION 'file delete: unexpected body of %', fn;
    END IF;
    EXECUTE replace(def, anchor, anchor || quote_literal('app.file_uses') || ',' || quote_literal('app.file_gone') || ',');
  END LOOP;
END $$;--> statement-breakpoint
-- A shared part whose file was deleted keeps its line for the team, without the name; opening it stays refused (service_file reads ready files only).
DO $$
DECLARE definition text; patched text;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.service_for_volunteer_open(uuid,uuid)'::regprocedure);
  patched := pg_catalog.replace(definition, $a$jsonb_build_object('name', f.name, 'mime', f.mime, 'position', p.position)$a$,
    $b$jsonb_build_object('name', CASE WHEN f.status = 'deleted' THEN '' ELSE f.name END, 'mime', f.mime, 'position', p.position)
      || CASE WHEN f.status = 'deleted' THEN jsonb_build_object('deleted', true) ELSE '{}'::jsonb END$b$);
  patched := pg_catalog.replace(patched, $a$f.id = p.file_id AND f.status = 'ready' AND NOT f.social_upload)) ORDER BY p.position)$a$,
    $b$f.id = p.file_id AND f.status IN ('ready', 'deleted') AND NOT f.social_upload)) ORDER BY p.position)$b$);
  IF pg_catalog.strpos(patched, $c$f.status IN ('ready', 'deleted')$c$) = 0 OR pg_catalog.strpos(patched, $c$jsonb_build_object('deleted', true)$c$) = 0 THEN
    RAISE EXCEPTION 'files delete: unexpected service_for_volunteer';
  END IF;
  EXECUTE patched;
END $$;
