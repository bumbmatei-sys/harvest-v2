-- Joining through a member's invite link locked the community row FOR SHARE (community_member_inviter, 0237) and then, in the same transaction,
-- the 0268 count trigger updated that row. Two such joins each held the share lock and waited for the other to release it: deadlock (40P01).
-- (0237:129-131.) FOR NO KEY UPDATE is the lock the update takes anyway, so joins of one community now queue. It still stops an owner switching links off in the
-- middle of a join, and, unlike FOR UPDATE, does not block the key-share locks of rows that reference the community.
DO $lock$
DECLARE signature constant text := 'public.community_member_inviter(uuid,uuid,text,boolean)'; definition text;
  anchor constant text := 'AND c.member_invites_enabled FOR SHARE;';
BEGIN
  definition := pg_catalog.pg_get_functiondef(signature::regprocedure);
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'expected one share lock in %', signature;
  END IF;
  EXECUTE pg_catalog.replace(definition, anchor, 'AND c.member_invites_enabled FOR NO KEY UPDATE;');
END
$lock$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_member_inviter(uuid,uuid,text,boolean) FROM PUBLIC;
--> statement-breakpoint
-- A person who left and rejoins through a link locked the community (above) before their own membership row, which the join updates later; leaving
-- and a host's ban take them the other way round (membership, then the count trigger's community update): deadlock. The join now takes the
-- person's own membership row first, the same order as those.
DO $lock$
DECLARE signature constant text := 'public.community_enter(text,integer,integer,jsonb,boolean,text,uuid)'; definition text;
  anchor constant text := 'inviter := public.community_member_inviter(c.tenant_id, c.id, p_invite_hash, true);';
  added constant text := 'PERFORM 1 FROM public.community_memberships own WHERE own.tenant_id = c.tenant_id AND own.community_id = c.id AND own.user_id = actor FOR UPDATE;
    ';
BEGIN
  definition := pg_catalog.pg_get_functiondef(signature::regprocedure);
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'expected one member link lookup in %', signature;
  END IF;
  EXECUTE pg_catalog.replace(definition, anchor, added || anchor);
END
$lock$;
--> statement-breakpoint
-- Deleting an account removed every membership in one statement, so the count trigger locked the communities in whatever order the rows were stored:
-- two people in the same two communities could deadlock. The memberships now go one community at a time, in community order.
DO $lock$
DECLARE signature constant text := 'public.account_delete(text)'; definition text;
  anchor constant text := 'DELETE FROM public.community_memberships WHERE user_id = actor;';
  ordered constant text := 'DECLARE membership record; BEGIN
    FOR membership IN SELECT x.community_id FROM public.community_memberships x WHERE x.user_id = actor ORDER BY x.community_id LOOP
      DELETE FROM public.community_memberships WHERE user_id = actor AND community_id = membership.community_id;
    END LOOP;
  END;';
BEGIN
  definition := pg_catalog.pg_get_functiondef(signature::regprocedure);
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'expected one membership delete in %', signature;
  END IF;
  EXECUTE pg_catalog.replace(definition, anchor, ordered);
END
$lock$;
