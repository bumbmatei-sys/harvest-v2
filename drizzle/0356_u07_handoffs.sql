ALTER TABLE "volunteer_invitations" ADD COLUMN "missed_slot_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
-- A yes to a team never fails for a full shift. The person is now told which one was full and what else on the team has places, and the
-- invitation keeps the full ones for the leader.
DO $$
DECLARE
  respond text := pg_get_functiondef('public.serving_respond(uuid,text,boolean)'::regprocedure);
  declared constant text := 'got jsonb := ''[]'';';
  taken constant text := 'got := got || to_jsonb(slot.id);
        END IF;';
  answered constant text := 'result := jsonb_build_object(''outcome'', ''ok'', ''tenantId'', tenant, ''roleId'', invitation.role_id, ''slotIds'', got);';
BEGIN
  IF length(respond) - length(replace(respond, declared, '')) <> length(declared) OR length(respond) - length(replace(respond, taken, '')) <> length(taken)
    OR length(respond) - length(replace(respond, answered, '')) <> length(answered) THEN
    RAISE EXCEPTION 'u07 handoffs: unexpected body of serving_respond';
  END IF;
  respond := replace(respond, declared, declared || ' missed uuid[] := ''{}'';');
  respond := replace(respond, taken, 'got := got || to_jsonb(slot.id);
        ELSIF NOT EXISTS (SELECT 1 FROM public.volunteer_assignments a WHERE a.tenant_id = tenant AND a.slot_id = slot.id AND a.user_id = me.id) THEN
          missed := missed || slot.id;
        END IF;');
  respond := replace(respond, answered, answered || '
      IF cardinality(missed) > 0 THEN
        UPDATE public.volunteer_invitations SET missed_slot_ids = missed WHERE tenant_id = tenant AND id = p_invitation;
        result := result || jsonb_build_object(
          ''full'', (SELECT jsonb_agg(jsonb_build_object(''slotId'', s.id, ''title'', s.title, ''startsAt'', s.starts_at, ''endsAt'', s.ends_at) ORDER BY s.starts_at, s.id)
            FROM public.volunteer_slots s WHERE s.tenant_id = tenant AND s.id = ANY(missed)),
          ''open'', coalesce((SELECT jsonb_agg(jsonb_build_object(''slotId'', s.id, ''title'', s.title, ''startsAt'', s.starts_at, ''endsAt'', s.ends_at) ORDER BY s.starts_at, s.id)
            FROM (SELECT * FROM public.volunteer_slots x WHERE x.tenant_id = tenant AND x.role_id = invitation.role_id AND x.starts_at > clock_timestamp()
              AND (SELECT count(*) FROM public.volunteer_assignments a WHERE a.tenant_id = tenant AND a.slot_id = x.id) < x.needed
              AND NOT EXISTS (SELECT 1 FROM public.volunteer_assignments a WHERE a.tenant_id = tenant AND a.slot_id = x.id AND a.user_id = me.id)
              ORDER BY x.starts_at, x.id LIMIT 5) s), ''[]''::jsonb));
      END IF;');
  EXECUTE respond;
END $$;
