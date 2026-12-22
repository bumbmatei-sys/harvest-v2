-- The same race as 0272, in more places: accepting a ministry or campaign invitation, enrolling in a course and answering an event could each wait for
-- the person's account deletion and then write their row again. Each now takes the person's account row first (account_lock_present, 0272), before
-- any lock of its own, and refuses a deleted account the way it refuses anything the person may not see. The same holds for a platform staff
-- grant and adding members to a channel. (Claiming a Connect response already locks the account in the service.) Accepting a ministry invitation also writes rows naming the inviter, so
-- it takes both accounts, in id order; without that it deadlocked with the inviter's deletion.
DO $patch$
DECLARE patch record; definition text;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ('public.workspace_invitation_accept(text)',
      'SELECT * INTO inv FROM public.workspace_invitations WHERE token_hash = hash FOR UPDATE;',
      'PERFORM public.account_lock_present(x.id) FROM (SELECT DISTINCT v.id FROM (VALUES (actor),
    ((SELECT w.created_by FROM public.workspace_invitations w WHERE w.token_hash = hash))) v(id) WHERE v.id IS NOT NULL ORDER BY v.id) x;
  IF NOT public.account_lock_present(actor) THEN PERFORM set_config(''app.access_token'', previous_token, true); RETURN ''{"outcome":"not_found"}''::jsonb; END IF;
  '),
    ('public.platform_staff_grant(text,text,text)',
      'PERFORM set_config(''app.platform_staff'', ''on'', true);',
      'IF NOT public.account_lock_present(p_user) THEN RETURN false; END IF;
  '),
    ('public.community_channel_members_set(text,uuid,text[])',
      'PERFORM 1 FROM public.community_channels WHERE id=p_channel AND community_id=ctx.community FOR UPDATE;',
      'PERFORM public.account_lock_present(x.id) FROM (SELECT DISTINCT u.id FROM pg_catalog.unnest(p_users || actor) u(id) WHERE u.id IS NOT NULL ORDER BY u.id) x;
 '),
    ('public.campaign_invitation_accept(text)',
      'SELECT lower(btrim(u.email)) INTO actor_email FROM public.users u WHERE u.id = actor;',
      'IF NOT public.account_lock_present(actor) THEN RETURN ''{"outcome":"not_found"}''::jsonb; END IF;
  '),
    ('public.catalog_access(text,text,uuid)',
      '<<resolve>>',
      'IF p_action = ''enrol'' AND actor IS NOT NULL AND NOT public.account_lock_present(actor) THEN RETURN NULL; END IF;
  '),
    ('public.event_public_rsvp(text,text,text)',
      'prior := public.bio_scope_clear(true);',
      'IF NOT public.account_lock_present(actor) THEN RETURN missing; END IF;
  '),
    ('public.events_perform(uuid,uuid,text,jsonb)',
      '-- Lock memberships before the event.',
      'IF p_action IN (''rsvp'',''join'') AND NOT public.account_lock_present(actor) THEN RETURN missing; END IF;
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
