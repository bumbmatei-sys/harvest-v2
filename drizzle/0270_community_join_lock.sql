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
