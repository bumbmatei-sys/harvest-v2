-- Point 50-A: repeating the same public RSVP state (e.g. pressing "Going" again) must not bump
-- event_rsvps.version or invalidate an already-issued QR check-in pass.
-- Point 50-B: retrying door "Mark as going" for someone already marked going and seated must
-- return ok with their current record instead of missing / 404 (with no version bump).
-- Both patches preserve exact function signatures, SECURITY DEFINER, search_path, grants and
-- all prior migration patches.
DO $$
DECLARE
  definition text;
  anchor text;
  replacement text;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.event_public_rsvp(text,text,text)'::regprocedure);
  anchor := $a$version = event_rsvps.version + 1, updated_at = clock_timestamp();$a$;
  replacement := $b$version = event_rsvps.version + 1, updated_at = clock_timestamp()
      WHERE event_rsvps.state IS DISTINCT FROM excluded.state;$b$;
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'event_rsvp_checkin_idempotency: expected one anchor in public.event_public_rsvp';
  END IF;
  EXECUTE pg_catalog.replace(definition, anchor, replacement);

  definition := pg_catalog.pg_get_functiondef('public.event_checkin_perform(uuid,uuid,text,text,jsonb)'::regprocedure);
  anchor := $a$      RETURNING r.* INTO rsvp;
    IF rsvp.user_id IS NULL THEN RETURN missing; END IF;$a$;
  replacement := $b$      RETURNING r.* INTO rsvp;
    IF rsvp.user_id IS NULL THEN
      SELECT r.* INTO rsvp FROM public.event_rsvps r
        WHERE r.tenant_id = p_tenant AND r.event_id = p_event
          AND (r.checkin_user_id = (p_input->>'userId')::uuid OR lower(r.user_id) = p_input->>'userId')
          AND public.event_checkin_user_id(r) = (p_input->>'userId')::uuid
          AND r.state = 'going'
          AND public.event_rsvp_seated(r, clock_timestamp());
      IF rsvp.user_id IS NULL THEN RETURN missing; END IF;
      RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('record',
        public.event_checkin_record(rsvp, (SELECT u.name FROM public.users u WHERE u.id = rsvp.user_id))));
    END IF;$b$;
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'event_rsvp_checkin_idempotency: expected one anchor in public.event_checkin_perform';
  END IF;
  EXECUTE pg_catalog.replace(definition, anchor, replacement);
END $$;
