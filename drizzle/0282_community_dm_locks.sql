-- U01-01 lock audit. A direct message is allowed partly on each person's ministry role, so community_dm_lock_members locks both people's rows.
-- Under the restricted migration owner only the sender's ministry row could be locked, so a send could race the recipient losing that role.
-- The policy covers the rows the function already reads and WITH CHECK (false) lets it lock them without writing them.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY chat_staff_lock ON public.workspace_members FOR UPDATE TO %I
    USING (tenant_id = nullif(current_setting('app.community_definer_tenant', true), '')::uuid) WITH CHECK (false)$p$, current_user);
END $$;--> statement-breakpoint
-- Lock order, matching account deletion: the people's account rows, then their ministry rows, then their memberships. Before, a first message
-- held the memberships while its new participant rows waited for the account row a deletion held, which was itself waiting for the memberships.
CREATE OR REPLACE FUNCTION public.community_dm_lock_members(p_tenant uuid, p_community uuid, p_users text[])
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM 1 FROM public.users WHERE id = ANY(p_users) ORDER BY id FOR KEY SHARE;
  PERFORM 1 FROM public.workspace_members
    WHERE tenant_id = p_tenant AND user_id = ANY(p_users) ORDER BY user_id FOR SHARE;
  PERFORM 1 FROM public.community_memberships
    WHERE tenant_id = p_tenant AND community_id = p_community AND user_id = ANY(p_users)
    ORDER BY user_id FOR UPDATE;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_dm_lock_members(uuid,uuid,text[]) FROM PUBLIC;
--> statement-breakpoint
-- An owner granting access while the same person first joins through a link both created the membership: deadlock, or a duplicate key on the
-- grant. Both now take one lock per community and person before any row lock (the grant in src/server/communities.ts).
DO $lock$
DECLARE signature constant text := 'public.community_enter(text,integer,integer,jsonb,boolean,text,uuid)'; definition text;
  anchor constant text := 'PERFORM set_config(''app.community_definer_tenant'', c.tenant_id::text, true);';
  added constant text := '
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(''community-person:'' || c.id::text || '':'' || actor, 0));';
BEGIN
  definition := pg_catalog.pg_get_functiondef(signature::regprocedure);
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'expected one scope line in %', signature;
  END IF;
  EXECUTE pg_catalog.replace(definition, anchor, anchor || added);
END
$lock$;
