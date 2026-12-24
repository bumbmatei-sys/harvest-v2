-- The older public author line (0223) and the /creators author address (0144 catalog_directory) named whoever made an item. Both now name only the
-- author the item shows, and only with that person's own yes while they are an owner or admin; otherwise there is no author and pages name the
-- ministry. The newest definitions are patched in place.
DO $$
DECLARE patch record; definition text;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ('public.catalog_directory(uuid,text,uuid,integer)', $old$LEFT JOIN public.users u ON u.id = i.created_by AND u.name <> ''$old$,
     $new$LEFT JOIN public.users u ON u.id = i.author_user_id AND length(trim(u.name)) > 0 AND EXISTS (SELECT 1 FROM public.workspace_authors a
      JOIN public.workspace_members m ON m.tenant_id = a.tenant_id AND m.user_id = a.user_id
      WHERE a.tenant_id = i.tenant_id AND a.user_id = u.id AND a.shown AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin'))$new$),
    ('public.catalog_directory(uuid,text,uuid,integer)', $old$set_config('app.discover_read','on',true);$old$,
     $new$set_config('app.discover_read','on',true);
  PERFORM set_config('app.author_read','on',true);$new$),
    ('public.catalog_access(text,text,uuid)', 'public.catalog_public_author(item.tenant_id, item.created_by)', 'public.catalog_public_author(item.tenant_id, item.author_user_id)')
  ) AS p(target, anchor, replacement) LOOP
    definition := pg_get_functiondef(patch.target::regprocedure);
    IF length(definition) - length(replace(definition, patch.anchor, '')) <> length(patch.anchor) THEN
      RAISE EXCEPTION 'author consent: expected one occurrence in % of %', patch.target, patch.anchor;
    END IF;
    EXECUTE replace(definition, patch.anchor, patch.replacement);
  END LOOP;
END $$;
