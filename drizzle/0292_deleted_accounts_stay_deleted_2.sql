-- The same race as 0290, in more places: accepting a ministry or campaign invitation, enrolling in a course and answering an event could each wait for
-- the person's account deletion and then write their row again. Each now takes the person's account row first (account_lock_present, 0290), before
-- any lock of its own, and refuses a deleted account the way it refuses anything the person may not see.
DO $patch$
DECLARE patch record; definition text;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ('public.workspace_invitation_accept(text)',
      'SELECT lower(btrim(u.email)) INTO actor_email FROM public.users u WHERE u.id = actor;',
      'IF NOT public.account_lock_present(actor) THEN RETURN ''{"outcome":"not_found"}''::jsonb; END IF;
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
