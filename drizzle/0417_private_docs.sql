-- "Owners and admins can see private docs": a collaborator whose Office access is "Manage" reads as an admin everywhere else in Office, but for a private
-- doc counts as a member, so they reach it only as its writer or through a share. Number provisional.
CREATE FUNCTION public.docs_role(p_tenant uuid, p_user text, p_role text, p_visibility text) RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN p_role = 'collaborator' AND p_visibility = 'private' AND public.access_role(p_tenant, p_user, 'office', p_role) = 'admin' THEN 'member'
    ELSE public.access_role(p_tenant, p_user, 'office', p_role) END
$$;
REVOKE ALL ON FUNCTION public.docs_role(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.docs_role(uuid, text, text, text) TO harvest_app;
--> statement-breakpoint
-- The share tables ask for a doc's visibility. Reading `docs` from their policies directly would recurse (the docs policy reads the shares).
CREATE FUNCTION public.docs_visibility(p_tenant uuid, p_doc uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE found_visibility text;
BEGIN
  IF p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid THEN RETURN NULL; END IF;
  PERFORM set_config('app.docs_visibility', 'on', true);
  SELECT d.visibility INTO found_visibility FROM public.docs d WHERE d.tenant_id = p_tenant AND d.id = p_doc;
  PERFORM set_config('app.docs_visibility', '', true);
  RETURN found_visibility;
END $$;
REVOKE ALL ON FUNCTION public.docs_visibility(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.docs_visibility(uuid, uuid) TO harvest_app;
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY docs_visibility_read ON public.docs FOR SELECT TO %I
    USING (current_setting('app.docs_visibility', true) = 'on' AND tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$p$, current_user);
END $$;
--> statement-breakpoint
-- Every policy on a doc's contents, as it stands, now asks docs_role.
DO $$
DECLARE r record; q text; c text; stmt text; changed integer := 0;
  ranked constant text := $re$access_role\(([a-z0-9_]+)\.tenant_id, \1\.user_id, 'office'::text, \1\.role_id\), \(([a-z0-9_]+)\.owner_id = \1\.user_id\), \2\.visibility$re$;
  ranked_as constant text := $re$docs_role(\1.tenant_id, \1.user_id, \1.role_id, \2.visibility), (\2.owner_id = \1.user_id), \2.visibility$re$;
  shared constant text := $re$access_role\(([a-z0-9_]+)\.tenant_id, \1\.user_id, 'office'::text, \1\.role_id\)$re$;
BEGIN
  FOR r IN SELECT p.tablename, p.policyname, p.qual, p.with_check FROM pg_policies p
    WHERE p.schemaname = 'public' AND p.tablename IN ('docs','doc_pages','doc_comments','doc_links','doc_attachments','doc_page_versions','doc_notifications','doc_shares','doc_page_shares')
      AND coalesce(p.qual, '') || coalesce(p.with_check, '') ~ $re$'office'::text$re$
      -- Creating a doc is left alone: it only ever makes the person's own.
      AND NOT (p.tablename = 'docs' AND p.cmd = 'INSERT')
  LOOP
    q := regexp_replace(r.qual, ranked, ranked_as, 'g'); c := regexp_replace(r.with_check, ranked, ranked_as, 'g');
    IF r.tablename IN ('doc_shares', 'doc_page_shares') THEN
      q := regexp_replace(q, shared, format($s$docs_role(\1.tenant_id, \1.user_id, \1.role_id, public.docs_visibility(%I.tenant_id, %I.doc_id))$s$, r.tablename, r.tablename), 'g');
      c := regexp_replace(c, shared, format($s$docs_role(\1.tenant_id, \1.user_id, \1.role_id, public.docs_visibility(%I.tenant_id, %I.doc_id))$s$, r.tablename, r.tablename), 'g');
    END IF;
    IF coalesce(q, '') || coalesce(c, '') ~ $re$'office'::text$re$ THEN RAISE EXCEPTION 'private docs: policy % on % was not rewritten', r.policyname, r.tablename; END IF;
    stmt := format('ALTER POLICY %I ON public.%I', r.policyname, r.tablename);
    IF q IS NOT NULL THEN stmt := stmt || ' USING (' || q || ')'; END IF;
    IF c IS NOT NULL THEN stmt := stmt || ' WITH CHECK (' || c || ')'; END IF;
    EXECUTE stmt; changed := changed + 1;
  END LOOP;
  IF changed < 19 THEN RAISE EXCEPTION 'private docs: only % policies rewritten', changed; END IF;
END $$;
--> statement-breakpoint
-- The guard on who may change a doc's reach follows the same rule.
DO $$
DECLARE definition text := pg_catalog.pg_get_functiondef('public.docs_sharing_guard()'::regprocedure);
  anchor constant text := $a$public.access_role(m.tenant_id, m.user_id, 'office', m.role_id)$a$;
BEGIN
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> 2 * pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'private docs: unexpected body of docs_sharing_guard'; END IF;
  EXECUTE pg_catalog.replace(definition, anchor, 'public.docs_role(m.tenant_id, m.user_id, m.role_id, OLD.visibility)');
END $$;
--> statement-breakpoint
-- The new owner-role flag is blanked with the others wherever a scope is cleared.
DO $$ DECLARE item text; definition text; anchor constant text := quote_literal('app.access_target') || ',';
BEGIN
  FOREACH item IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_catalog.pg_get_functiondef(item::regprocedure);
    IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN RAISE EXCEPTION 'private docs: unexpected body of %', item; END IF;
    EXECUTE pg_catalog.replace(definition, anchor, anchor || quote_literal('app.docs_visibility') || ',');
  END LOOP;
END $$;
