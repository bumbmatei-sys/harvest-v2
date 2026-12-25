-- U10-10 step 1, the server's remaining paths. Closing lets go of the ministry's Google and Microsoft accounts, a closing ministry asks a person nothing
-- and gives no join link, registration or check-in pass, keeping it needs no typed name, and it no longer holds its only owner's account. Number provisional.

-- Patch helper for this migration: each anchor must occur exactly once in the function as it now is.
CREATE FUNCTION pg_temp.closing_patch(p_function text, p_anchor text, p_new text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE def text := pg_catalog.pg_get_functiondef(p_function::regprocedure);
BEGIN
  IF (pg_catalog.length(def) - pg_catalog.length(pg_catalog.replace(def, p_anchor, ''))) <> pg_catalog.length(p_anchor) THEN
    RAISE EXCEPTION '%: expected exactly one %', p_function, p_anchor;
  END IF;
  EXECUTE pg_catalog.replace(def, p_anchor, p_new);
END $$;--> statement-breakpoint
-- The connections and half-made connections go on day 0. The triggers of 0350 note each account, and the release job disconnects it at the provider,
-- again until the provider confirms. Keeping the ministry does not bring them back: they are linked again.
CREATE FUNCTION public.ministry_closing_office() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.office_release', true), '');
BEGIN
  PERFORM set_config('app.office_release', 'on', true);
  DELETE FROM public.office_connect_attempts WHERE tenant_id = NEW.tenant_id;
  DELETE FROM public.office_connections WHERE tenant_id = NEW.tenant_id AND platform IS NOT NULL;
  PERFORM set_config('app.office_release', previous, true);
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.ministry_closing_office() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER ministry_closing_office AFTER INSERT ON public.ministry_closings FOR EACH ROW EXECUTE FUNCTION public.ministry_closing_office();--> statement-breakpoint
-- A ministry that is closing asks nobody anything, and an old question cannot be answered.
DO $$ BEGIN
  PERFORM pg_temp.closing_patch('public.followup_offers_mine()', $a$IF public.followup_offer_path(o.tenant_id, o.kind, o.target_id) IS NOT NULL$a$,
    $n$IF NOT public.ministry_closing(o.tenant_id) AND public.followup_offer_path(o.tenant_id, o.kind, o.target_id) IS NOT NULL$n$);
  PERFORM pg_temp.closing_patch('public.followup_offer_answer(uuid,boolean)', $a$IF o.id IS NOT NULL AND NOT public.followup_offer_refused(o.tenant_id, o.user_id) THEN$a$,
    $n$IF o.id IS NOT NULL AND NOT public.ministry_closing(o.tenant_id) AND NOT public.followup_offer_refused(o.tenant_id, o.user_id) THEN$n$);
END $$;--> statement-breakpoint
-- No join link and no check-in pass.
DO $$ BEGIN
  PERFORM pg_temp.closing_patch('public.event_my_link(uuid,uuid)', $a$IF actor IS NULL OR p_tenant IS NULL OR p_event IS NULL THEN RETURN result; END IF;$a$,
    $n$IF actor IS NULL OR p_tenant IS NULL OR p_event IS NULL OR public.ministry_closing(p_tenant) THEN RETURN result; END IF;$n$);
  PERFORM pg_temp.closing_patch('public.events_perform(uuid,uuid,text,jsonb)', $a$IF p_action='join' AND (access='{}'::jsonb$a$,
    $n$IF p_action='join' AND public.ministry_closing(p_tenant) THEN RETURN missing; END IF;
  IF p_action='join' AND (access='{}'::jsonb$n$);
  PERFORM pg_temp.closing_patch('public.event_checkin_perform(uuid,uuid,text,text,jsonb)', E'missing constant jsonb := \'{"outcome":"not_found"}\';\nBEGIN\n',
    E'missing constant jsonb := \'{"outcome":"not_found"}\';\nBEGIN\n  IF public.ministry_closing(p_tenant) THEN RETURN missing; END IF;\n');
END $$;--> statement-breakpoint
-- A person's registrations leave out a closing ministry's events: the registration page, the calendar file and the reminders go with them.
ALTER FUNCTION public.my_events() RENAME TO my_events_all;--> statement-breakpoint
CREATE FUNCTION public.my_events() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE found jsonb := public.my_events_all();
BEGIN
  RETURN (SELECT coalesce(jsonb_agg(x.item ORDER BY x.n), '[]'::jsonb) FROM jsonb_array_elements(found) WITH ORDINALITY AS x(item, n)
    WHERE NOT public.ministry_closing((x.item->>'tenantId')::uuid));
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.my_events_all() FROM PUBLIC, harvest_app;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.my_events() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.my_events() TO harvest_app;--> statement-breakpoint
-- Undo is meant to be easy: the owner signs in again (checked by the app) and keeps it. Only closing asks for the typed name.
DO $$ BEGIN
  PERFORM pg_temp.closing_patch('public.ministry_set_closing(uuid,text,boolean)', $a$IF btrim(coalesce(p_name, '')) IS DISTINCT FROM btrim(stored) THEN$a$,
    $n$IF p_close AND btrim(coalesce(p_name, '')) IS DISTINCT FROM btrim(stored) THEN$n$);
END $$;--> statement-breakpoint
-- A closing ministry no longer blocks its only owner's account deletion. With the account gone, nobody is left to keep it.
DO $$ BEGIN
  PERFORM pg_temp.closing_patch('public.account_sole_owner_ministries(text)', $a$WHERE m.user_id = p_actor AND$a$,
    $n$WHERE m.user_id = p_actor AND NOT public.ministry_closing(m.tenant_id) AND$n$);
END $$;
