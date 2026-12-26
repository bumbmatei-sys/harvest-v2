-- The ministry owner is read from the stored base role (role_id) on purpose, as in 0260: owner is never grant-derived, so public.access_role is not consulted.
-- Leaving or being removed from a ministry ends every staff role in the ministry's communities: the person stays an ordinary member, a community they
-- owned goes to an owner of the ministry, and the documents shared with them are no longer shared (26 Dec 2026). One trigger covers removal, leaving
-- and account deletion. An archived community's livestream takes no more comments or prayer requests.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY staff_leave ON public.workspace_members FOR SELECT TO %I
    USING (tenant_id = nullif(current_setting('app.staff_leaving_tenant', true), '')::uuid)$p$, current_user);
  EXECUTE format($p$CREATE POLICY staff_leave ON public.doc_shares TO %I
    USING (tenant_id = nullif(current_setting('app.staff_leaving_tenant', true), '')::uuid AND user_id = nullif(current_setting('app.staff_leaving_user', true), ''))
    WITH CHECK (false)$p$, current_user);
  EXECUTE format($p$CREATE POLICY staff_leave ON public.doc_page_shares TO %I
    USING (tenant_id = nullif(current_setting('app.staff_leaving_tenant', true), '')::uuid AND user_id = nullif(current_setting('app.staff_leaving_user', true), ''))
    WITH CHECK (false)$p$, current_user);
END $$;
--> statement-breakpoint
-- Gives a community to an owner of its ministry. An archived community takes no new member (0366); this hand-over alone is let through, by a flag only
-- a function running as the owner can use.
CREATE FUNCTION public.community_hand_over(p_tenant uuid, p_community uuid, p_heir text) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.community_hand_over', true), '');
BEGIN
  PERFORM set_config('app.community_hand_over', p_community::text, true);
  -- A row already there is changed; an insert first would meet the archive guard before the conflict is seen.
  UPDATE public.community_memberships SET role = 'owner', status = 'active', joined_at = coalesce(joined_at, now()), muted_until = NULL, updated_at = now()
    WHERE tenant_id = p_tenant AND community_id = p_community AND user_id = p_heir;
  IF NOT FOUND THEN
    INSERT INTO public.community_memberships (tenant_id, community_id, user_id, role, status, joined_at) VALUES (p_tenant, p_community, p_heir, 'owner', 'active', now());
  END IF;
  PERFORM set_config('app.community_hand_over', previous, true);
END $$;
REVOKE ALL ON FUNCTION public.community_hand_over(uuid, uuid, text) FROM PUBLIC, harvest_app;
--> statement-breakpoint
DO $$ DECLARE item text; definition text; patched text; anchor constant text := quote_literal('app.access_target') || ',';
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.community_archive_join_guard()'::regprocedure);
  patched := pg_catalog.replace(definition, 'IF public.community_is_archived(', $g$IF NOT (current_user <> 'harvest_app' AND NEW.community_id::text = coalesce(current_setting('app.community_hand_over', true), ''))
      AND public.community_is_archived($g$);
  IF patched = definition THEN RAISE EXCEPTION 'hand-over: unexpected archive join guard'; END IF;
  EXECUTE patched;
  FOREACH item IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_catalog.pg_get_functiondef(item::regprocedure);
    IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN RAISE EXCEPTION 'hand-over: unexpected body of %', item; END IF;
    EXECUTE pg_catalog.replace(definition, anchor, anchor || quote_literal('app.community_hand_over') || ',' || quote_literal('app.staff_leaving_tenant') || ',' || quote_literal('app.staff_leaving_user') || ',');
  END LOOP;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.end_ministry_staff_roles(p_tenant uuid, p_user text) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.community_definer_tenant', true), ''); heir text; owned uuid;
BEGIN
  PERFORM set_config('app.staff_leaving_tenant', p_tenant::text, true);
  PERFORM set_config('app.staff_leaving_user', p_user, true);
  PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
  SELECT w.user_id INTO heir FROM public.workspace_members w WHERE w.tenant_id = p_tenant AND w.role_id = 'owner' AND w.user_id <> p_user
    ORDER BY (w.user_id = nullif(current_setting('app.user_id', true), '')) DESC, w.user_id LIMIT 1;
  IF heir IS NOT NULL THEN
    FOR owned IN SELECT m.community_id FROM public.community_memberships m WHERE m.tenant_id = p_tenant AND m.user_id = p_user AND m.role = 'owner' LOOP
      PERFORM public.community_hand_over(p_tenant, owned, heir);
    END LOOP;
  END IF;
  UPDATE public.community_memberships SET role = 'member', can_manage_support = false, updated_at = now()
    WHERE tenant_id = p_tenant AND user_id = p_user AND role IN ('owner', 'admin', 'moderator');
  DELETE FROM public.doc_page_shares WHERE tenant_id = p_tenant AND user_id = p_user;
  DELETE FROM public.doc_shares WHERE tenant_id = p_tenant AND user_id = p_user;
  PERFORM set_config('app.community_definer_tenant', previous, true);
  PERFORM set_config('app.staff_leaving_tenant', '', true);
  PERFORM set_config('app.staff_leaving_user', '', true);
END $$;
REVOKE ALL ON FUNCTION public.end_ministry_staff_roles(uuid, text) FROM PUBLIC, harvest_app;
--> statement-breakpoint
CREATE FUNCTION public.workspace_member_staff_ends() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM public.end_ministry_staff_roles(OLD.tenant_id, OLD.user_id);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.workspace_member_staff_ends() FROM PUBLIC, harvest_app;
CREATE TRIGGER workspace_member_staff_ends AFTER DELETE ON public.workspace_members FOR EACH ROW EXECUTE FUNCTION public.workspace_member_staff_ends();
--> statement-breakpoint
DO $$ DECLARE item record; definition text; patched text;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('public.community_live_comment_post(text,uuid,uuid,text)', $a$IF ctx.muted THEN$a$,
      $b$IF EXISTS (SELECT FROM public.communities a WHERE a.tenant_id = ctx.tenant AND a.id = ctx.community AND a.archived_at IS NOT NULL) THEN
    RETURN public.community_live_comment_done('{"outcome":"closed"}');
  END IF;
  IF ctx.muted THEN$b$),
    ('public.community_live_prayer_submit(text,uuid,uuid,text,boolean,boolean,jsonb)', $a$IF p_id IS NULL OR p_identity IS NULL$a$,
      $b$IF EXISTS (SELECT FROM public.communities a WHERE a.tenant_id = ctx.tenant AND a.id = ctx.community AND a.archived_at IS NOT NULL) THEN
    RETURN public.community_live_comment_done('{"outcome":"not_found"}');
  END IF;
  IF p_id IS NULL OR p_identity IS NULL$b$)
  ) AS v(signature, anchor, replacement) LOOP
    definition := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(definition, item.anchor, item.replacement);
    IF patched = definition THEN RAISE EXCEPTION 'archived livestream: unexpected body of %', item.signature; END IF;
    EXECUTE patched;
  END LOOP;
END $$;
--> statement-breakpoint
-- Account deletion removes the person's community rows before the ministry membership, so a community they own is handed over first.
DO $$ DECLARE definition text; patched text;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DECLARE membership record; BEGIN', $a$DECLARE membership record; BEGIN
    FOR membership IN SELECT DISTINCT x.tenant_id FROM public.community_memberships x WHERE x.user_id = actor AND x.role = 'owner' ORDER BY x.tenant_id LOOP
      PERFORM public.end_ministry_staff_roles(membership.tenant_id, actor);
    END LOOP;$a$);
  IF patched = definition THEN RAISE EXCEPTION 'hand-over: unexpected body of account_delete'; END IF;
  EXECUTE patched;
END $$;
--> statement-breakpoint
-- Rows left behind before this: every removal and leave is in the audit log. A staff role untouched since then, or held by someone who is still not of
-- the ministry, ends now; so do document shares made before the last removal.
DO $$ DECLARE gone record; heir text; owned uuid;
BEGIN
  EXECUTE format($p$CREATE POLICY staff_repair ON public.audit_logs FOR SELECT TO %I USING (action IN ('member.remove', 'member.leave'))$p$, current_user);
  FOR gone IN SELECT a.tenant_id, CASE WHEN a.action = 'member.remove' THEN a.target_id ELSE a.actor_id END AS user_id, max(a.created_at) AS at
    FROM public.audit_logs a WHERE a.action IN ('member.remove', 'member.leave') AND a.tenant_id IS NOT NULL GROUP BY 1, 2 LOOP
    PERFORM set_config('app.staff_leaving_tenant', gone.tenant_id::text, true);
    PERFORM set_config('app.staff_leaving_user', gone.user_id, true);
    PERFORM set_config('app.community_definer_tenant', gone.tenant_id::text, true);
    IF NOT EXISTS (SELECT FROM public.workspace_members w WHERE w.tenant_id = gone.tenant_id AND w.user_id = gone.user_id) THEN
      PERFORM public.end_ministry_staff_roles(gone.tenant_id, gone.user_id);
      CONTINUE;
    END IF;
    -- Joined again since: only what has not been touched since they left is left over.
    SELECT w.user_id INTO heir FROM public.workspace_members w WHERE w.tenant_id = gone.tenant_id AND w.role_id = 'owner' AND w.user_id <> gone.user_id ORDER BY w.user_id LIMIT 1;
    IF heir IS NOT NULL THEN
      FOR owned IN SELECT m.community_id FROM public.community_memberships m WHERE m.tenant_id = gone.tenant_id AND m.user_id = gone.user_id AND m.role = 'owner' AND m.updated_at < gone.at LOOP
        PERFORM public.community_hand_over(gone.tenant_id, owned, heir);
      END LOOP;
    END IF;
    UPDATE public.community_memberships SET role = 'member', can_manage_support = false, updated_at = now()
      WHERE tenant_id = gone.tenant_id AND user_id = gone.user_id AND role IN ('owner', 'admin', 'moderator') AND updated_at < gone.at;
    DELETE FROM public.doc_page_shares WHERE tenant_id = gone.tenant_id AND user_id = gone.user_id AND created_at < gone.at;
    DELETE FROM public.doc_shares WHERE tenant_id = gone.tenant_id AND user_id = gone.user_id AND created_at < gone.at;
  END LOOP;
  -- A community nobody owns (its owner deleted their account) goes to an owner of the ministry.
  EXECUTE format($p$CREATE POLICY staff_repair ON public.communities FOR SELECT TO %I USING (true)$p$, current_user);
  EXECUTE format($p$CREATE POLICY staff_repair ON public.community_memberships FOR SELECT TO %I USING (true)$p$, current_user);
  FOR gone IN SELECT c.tenant_id, c.id FROM public.communities c
    WHERE NOT EXISTS (SELECT FROM public.community_memberships m WHERE m.tenant_id = c.tenant_id AND m.community_id = c.id AND m.role = 'owner') LOOP
    PERFORM set_config('app.staff_leaving_tenant', gone.tenant_id::text, true);
    PERFORM set_config('app.community_definer_tenant', gone.tenant_id::text, true);
    SELECT w.user_id INTO heir FROM public.workspace_members w WHERE w.tenant_id = gone.tenant_id AND w.role_id = 'owner' ORDER BY w.user_id LIMIT 1;
    IF heir IS NOT NULL THEN PERFORM public.community_hand_over(gone.tenant_id, gone.id, heir); END IF;
  END LOOP;
  DROP POLICY staff_repair ON public.community_memberships;
  DROP POLICY staff_repair ON public.communities;
  PERFORM set_config('app.community_definer_tenant', '', true);
  PERFORM set_config('app.staff_leaving_tenant', '', true);
  PERFORM set_config('app.staff_leaving_user', '', true);
  DROP POLICY staff_repair ON public.audit_logs;
END $$;
