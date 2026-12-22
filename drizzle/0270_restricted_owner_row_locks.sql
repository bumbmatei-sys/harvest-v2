-- U01-01: two faults that only appear with the restricted migration owner used on staging and production (the test database's usual superuser
-- owner bypasses row security, which hid both). SELECT ... FOR UPDATE / FOR SHARE also applies the table's UPDATE policies, so where a function
-- owner had only a SELECT policy the rows were silently left out: no lock, and no row either.
--
-- 1. public.account_delete: two owners deleting their accounts at once both succeeded and left the ministry with no owner, because its
--    FOR UPDATE could not see a co-owner's row. No permission changes: it now takes the per-ministry ownership lock that leaving, removing,
--    role changes and ownership transfer take in the application (src/server/tenancy.ts, lockOwnership), in ministry order, before any row lock.
DO $$
DECLARE def text; updated text;
  needle constant text := 'PERFORM 1 FROM public.workspace_members m WHERE public.access_role(';
  added constant text := 'PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(''workspace-owners:'' || o.tenant_id::text, 0))
    FROM (SELECT x.tenant_id FROM public.workspace_members x WHERE x.user_id = actor ORDER BY x.tenant_id) o;
  ';
BEGIN
  def := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  updated := pg_catalog.replace(def, needle, added || needle);
  IF pg_catalog.length(updated) - pg_catalog.length(def) <> pg_catalog.length(added) THEN
    RAISE EXCEPTION 'account_delete: expected one owner row lock';
  END IF;
  EXECUTE updated;
END $$;--> statement-breakpoint
-- 2. public.campaign_invitation_accept: the draft it reads FOR SHARE was invisible, so every pending team invitation answered "no longer open".
--    The policy covers only the rows the function may already read; WITH CHECK (false) lets it lock them without being able to write them.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY campaign_invitations_definer_drafts_lock ON public.campaign_drafts FOR UPDATE TO %I
    USING (tenant_id = nullif(current_setting('app.campaign_invite_tenant', true), '')::uuid) WITH CHECK (false)$p$, current_user);
END $$;
