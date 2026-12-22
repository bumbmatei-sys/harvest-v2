-- U01-01: two faults that only appear with the restricted migration owner used on staging and production (the test database's usual superuser
-- owner bypasses row security, which hid both). SELECT ... FOR UPDATE / FOR SHARE also applies the table's UPDATE policies, so where a function
-- owner had only a SELECT policy the rows were silently left out: no lock, and no row either.
-- 1. public.account_delete: two owners deleting their accounts at once both succeeded and left the ministry with no owner, because its
--    FOR UPDATE could not see a co-owner's row. No permission changes: it now takes the per-ministry ownership lock that leaving, removing,
--    role changes and ownership transfer take in the application (src/server/tenancy.ts, lockOwnership), in ministry order. The lock comes
--    before the person's own users row: the other paths hold it while writing audit rows that point at that row, so the reverse order deadlocks.
DO $$
DECLARE def text;
  patch record;
  begin_line constant text := 'PERFORM public.account_erase_begin(actor);';
  user_lock constant text := 'SELECT u.email INTO old_email FROM public.users u WHERE u.id = actor FOR UPDATE;';
  missing constant text := 'IF NOT FOUND THEN RETURN pg_catalog.jsonb_build_object(''outcome'', ''not_found''); END IF;';
BEGIN
  def := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  -- Each anchor must occur exactly once; a changed definition stops the migration instead of being patched wrongly.
  FOR patch IN SELECT * FROM (VALUES (begin_line), (user_lock), (missing)) AS anchors(anchor) LOOP
    IF pg_catalog.length(def) - pg_catalog.length(pg_catalog.replace(def, patch.anchor, '')) <> pg_catalog.length(patch.anchor) THEN
      RAISE EXCEPTION 'account_delete: expected exactly one "%"', patch.anchor;
    END IF;
  END LOOP;
  def := pg_catalog.replace(def, begin_line, '');
  def := pg_catalog.replace(def, missing, 'IF NOT FOUND THEN PERFORM public.account_erase_end(); RETURN pg_catalog.jsonb_build_object(''outcome'', ''not_found''); END IF;');
  def := pg_catalog.replace(def, user_lock, begin_line || '
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(''workspace-owners:'' || o.tenant_id::text, 0))
    FROM (SELECT x.tenant_id FROM public.workspace_members x WHERE x.user_id = actor ORDER BY x.tenant_id) o;
  ' || user_lock);
  EXECUTE def;
END $$;--> statement-breakpoint
-- 2. public.campaign_invitation_accept: the draft it reads FOR SHARE was invisible, so every pending team invitation answered "no longer open".
--    The policy covers only the rows the function may already read; WITH CHECK (false) lets it lock them without being able to write them.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY campaign_invitations_definer_drafts_lock ON public.campaign_drafts FOR UPDATE TO %I
    USING (tenant_id = nullif(current_setting('app.campaign_invite_tenant', true), '')::uuid) WITH CHECK (false)$p$, current_user);
END $$;
