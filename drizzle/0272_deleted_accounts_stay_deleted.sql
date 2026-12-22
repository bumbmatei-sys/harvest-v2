-- A join that waited for the same person's account deletion put the deleted account back as an active member, and a join, ban or appeal
-- decision could deadlock with the deletion. Each now locks the person's account row first, the row account deletion holds, in this order:
-- account row, community-person lock, membership, community. The grant and the approval do the same in the application. Leaving a community
-- takes it too: it held the membership while the exit record needed the account row.
-- A deleted account keeps a tombstone row whose address is 'deleted-...@deleted.invalid', written in the deletion's own transaction; it is
-- read from users because account_deletions is closed to everything but the deletion itself.
-- The lock is one function of the migration owner: a row lock needs UPDATE on users, which no other definer owner gets for this.
CREATE FUNCTION public.account_lock_present(p_user text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM 1 FROM public.users u WHERE u.id = p_user AND u.email NOT LIKE 'deleted-%@deleted.invalid' FOR KEY SHARE;
  RETURN FOUND;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.account_lock_present(text) FROM PUBLIC;--> statement-breakpoint
DO $patch$
DECLARE patch record; definition text;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ('public.community_enter(text,integer,integer,jsonb,boolean,text,uuid)',
      'PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(''community-person:''',
      'IF NOT public.account_lock_present(actor) THEN PERFORM public.community_definer_reset(); RETURN CASE WHEN via_invite THEN ''invite_invalid'' ELSE ''not_found'' END; END IF;
  '),
    ('public.community_dm_member_moderate_core(text,text,text,integer,boolean)',
      'SELECT * INTO target FROM public.community_memberships',
      'PERFORM public.account_lock_present(p_user_id);
  '),
    ('public.community_leave(text,text,text)',
      'SELECT * INTO m FROM public.community_memberships',
      'PERFORM public.account_lock_present(actor);
  '),
    ('public.community_appeal_decide(text,uuid,text,text)',
      'SELECT * INTO a FROM public.community_appeals',
      'PERFORM public.account_lock_present((SELECT x.user_id FROM public.community_appeals x
    WHERE x.tenant_id = ctx.o_tenant AND x.community_id = ctx.o_community AND x.id = p_appeal_id));
  ')
  ) AS patches(signature, anchor, added) LOOP
    definition := pg_catalog.pg_get_functiondef(patch.signature::regprocedure);
    -- Each anchor must occur exactly once; a changed definition stops the migration instead of being patched wrongly.
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, patch.anchor, '')) <> pg_catalog.length(patch.anchor) THEN
      RAISE EXCEPTION 'expected one "%" in %', patch.anchor, patch.signature;
    END IF;
    EXECUTE pg_catalog.replace(definition, patch.anchor, patch.added || patch.anchor);
  END LOOP;
END
$patch$;
