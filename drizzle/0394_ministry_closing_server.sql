-- U10-10, the server's remaining paths. Closing lets go of the ministry's Google, Microsoft, social and ad accounts, cancels its upcoming events (marked, so the owner
-- can put them back one by one after an undo), tells guests, owners and admins in the app, asks a person nothing and gives no join link, registration or
-- check-in pass. Keeping it needs no typed name, and it no longer holds its only owner's account. Nothing is sent and nothing is erased.
ALTER TABLE "event_notices" DROP CONSTRAINT "event_notice_kind";--> statement-breakpoint
ALTER TABLE "event_notices" DROP CONSTRAINT "event_notice_subject";--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "cancelled_by_closing_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "event_notices" ADD CONSTRAINT "event_notice_kind" CHECK ("event_notices"."kind" in ('changed', 'cancelled', 'seat_free', 'restored', 'ministry_closing'));--> statement-breakpoint
ALTER TABLE "event_notices" ADD CONSTRAINT "event_notice_subject" CHECK (num_nonnulls("event_notices"."event_id", "event_notices"."live_event_id") = case when "event_notices"."kind" = 'ministry_closing' then 0 else 1 end and ("event_notices"."live_event_id" is null) = ("event_notices"."live_starts_at" is null));--> statement-breakpoint
-- Patch helper for this migration: each anchor must occur exactly once in the function as it now is.
CREATE FUNCTION pg_temp.closing_patch(p_function text, p_anchor text, p_new text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE def text := pg_catalog.pg_get_functiondef(p_function::regprocedure);
BEGIN
  IF (pg_catalog.length(def) - pg_catalog.length(pg_catalog.replace(def, p_anchor, ''))) <> pg_catalog.length(p_anchor) THEN
    RAISE EXCEPTION '%: expected exactly one %', p_function, p_anchor;
  END IF;
  EXECUTE pg_catalog.replace(def, p_anchor, p_new);
END $$;--> statement-breakpoint
-- Connected accounts and half-made connections go on day 0. Each is noted and disconnected at the provider by the release jobs,
-- again until the provider confirms. Keeping the ministry does not bring them back: they are linked again.
CREATE FUNCTION public.ministry_closing_office() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.office_release', true), ''); prior_definer text := coalesce(current_setting('app.social_definer', true), '');
  prior_exempt text := coalesce(current_setting('app.closing_exempt', true), ''); released jsonb;
BEGIN
  PERFORM set_config('app.office_release', 'on', true);
  PERFORM set_config('app.social_definer', 'on', true);
  PERFORM set_config('app.closing_exempt', 'on', true);
  -- What will need linking again if the ministry is kept: the kind and network only, never an address or a name.
  SELECT coalesce(jsonb_agg(DISTINCT x.account), '[]'::jsonb) INTO released FROM (
    SELECT jsonb_build_object('type', c.kind, 'platform', c.platform) AS account FROM public.office_connections c WHERE c.tenant_id = NEW.tenant_id AND c.platform IS NOT NULL
    UNION ALL SELECT jsonb_build_object('type', 'social', 'platform', s.platform) FROM public.social_connections s WHERE s.tenant_id = NEW.tenant_id AND s.status <> 'revoked') x;
  DELETE FROM public.office_connect_attempts WHERE tenant_id = NEW.tenant_id;
  DELETE FROM public.office_connections WHERE tenant_id = NEW.tenant_id AND platform IS NOT NULL;
  -- Social, blog and ad accounts, as a disconnect asked for here: the posting worker tells the provider (0369).
  UPDATE public.social_connections SET status = 'revoked', health_code = 'removed_by_ministry', version = version + 1, updated_at = now()
    WHERE tenant_id = NEW.tenant_id AND status <> 'revoked';
  -- Only for a closing asked for now, not one replayed after a restore.
  IF released <> '[]'::jsonb AND nullif(current_setting('app.tenant_id', true), '') = NEW.tenant_id::text THEN
    INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata)
      VALUES (NEW.tenant_id, NEW.closed_by, 'ministry.close_accounts', NEW.tenant_id::text, jsonb_build_object('accounts', released));
  END IF;
  PERFORM set_config('app.closing_exempt', prior_exempt, true);
  PERFORM set_config('app.social_definer', prior_definer, true);
  PERFORM set_config('app.office_release', previous, true);
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.ministry_closing_office() FROM PUBLIC, harvest_app;--> statement-breakpoint
-- Before the closing row exists: from then on the social definer policy (0364) shows none of this ministry's connections, not even to this.
CREATE TRIGGER ministry_closing_office BEFORE INSERT ON public.ministry_closings FOR EACH ROW EXECUTE FUNCTION public.ministry_closing_office();--> statement-breakpoint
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
-- A person's registrations leave out a closing ministry's events, with their reminders; a cancelled one stays, so a guest can read that it was called off.
-- A closing ministry's rows are hidden even inside this function, and its own resets clear the exemption: it is set after them.
DO $$ BEGIN
  PERFORM pg_temp.closing_patch('public.my_events()', $a$PERFORM set_config('app.my_events', 'on', true);$a$,
    $n$PERFORM set_config('app.closing_exempt', 'on', true);
  PERFORM set_config('app.my_events', 'on', true);$n$);
END $$;--> statement-breakpoint
ALTER FUNCTION public.my_events() RENAME TO my_events_all;--> statement-breakpoint
CREATE FUNCTION public.my_events() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := coalesce(current_setting('app.closing_exempt', true), ''); rows_found jsonb;
BEGIN
  rows_found := public.my_events_all();
  PERFORM set_config('app.closing_exempt', prior, true);
  RETURN (SELECT coalesce(jsonb_agg(x.item ORDER BY x.n), '[]'::jsonb) FROM jsonb_array_elements(rows_found) WITH ORDINALITY AS x(item, n)
    WHERE x.item->>'status' = 'cancelled' OR NOT public.ministry_closing((x.item->>'tenantId')::uuid));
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
END $$;--> statement-breakpoint
-- Day 0, in the closing transaction: upcoming events are cancelled and marked (the 0365 trigger tells the people who answered), and the owners and admins
-- get one notice each. Registrations are kept. Past events are not touched. Keeping the ministry withdraws the notice; events stay cancelled.
CREATE FUNCTION public.ministry_closing_events() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid; prior_events text := coalesce(current_setting('app.events_tenant', true), ''); prior_exempt text := coalesce(current_setting('app.closing_exempt', true), '');
BEGIN
  IF TG_OP = 'DELETE' THEN
    tenant := OLD.tenant_id;
    PERFORM set_config('app.event_notice', tenant::text, true);
    DELETE FROM public.event_notices WHERE tenant_id = tenant AND kind = 'ministry_closing';
    PERFORM set_config('app.event_notice', '', true);
    RETURN NULL;
  END IF;
  tenant := NEW.tenant_id;
  PERFORM set_config('app.events_tenant', tenant::text, true);
  PERFORM set_config('app.closing_exempt', 'on', true);
  UPDATE public.events SET status = 'cancelled', cancelled_by_closing_at = now(), version = version + 1, updated_at = now()
    WHERE tenant_id = tenant AND status = 'published' AND ends_at > now();
  PERFORM set_config('app.event_notice', tenant::text, true);
  INSERT INTO public.event_notices (tenant_id, recipient_user_id, group_key, kind)
    SELECT tenant, m.user_id, tenant, 'ministry_closing' FROM public.workspace_members m WHERE m.tenant_id = tenant AND m.role_id IN ('owner', 'admin')
    ON CONFLICT (tenant_id, recipient_user_id, group_key) WHERE read_at IS NULL DO UPDATE SET created_at = now();
  PERFORM set_config('app.event_notice', '', true);
  PERFORM set_config('app.closing_exempt', prior_exempt, true);
  PERFORM set_config('app.events_tenant', prior_events, true);
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.ministry_closing_events() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER ministry_closing_events AFTER INSERT OR DELETE ON public.ministry_closings FOR EACH ROW EXECUTE FUNCTION public.ministry_closing_events();--> statement-breakpoint
-- The events closing cancelled that can still be put back, for the owner.
CREATE FUNCTION public.events_cancelled_by_closing(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior text := coalesce(current_setting('app.events_tenant', true), ''); listed jsonb;
BEGIN
  IF actor IS NULL OR p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid THEN RETURN '[]'::jsonb; END IF;
  PERFORM 1 FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor AND public.access_role(p_tenant, actor, 'settings', m.role_id) = 'owner';
  IF NOT FOUND THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'startsAt', e.starts_at, 'endsAt', e.ends_at, 'timeZone', e.time_zone) ORDER BY e.starts_at, e.id), '[]'::jsonb)
    INTO listed FROM public.events e WHERE e.tenant_id = p_tenant AND e.status = 'cancelled' AND e.cancelled_by_closing_at IS NOT NULL AND e.ends_at > now();
  PERFORM set_config('app.events_tenant', prior, true);
  RETURN listed;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.events_cancelled_by_closing(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.events_cancelled_by_closing(uuid) TO harvest_app;--> statement-breakpoint
-- One event put back by the owner of a ministry that is open again. An event that has ended cannot be. The people who answered are told once, about that
-- date alone: its own group, so a repeating event's unread "Cancelled" for the other dates is not replaced.
CREATE FUNCTION public.event_restore_after_closing(p_tenant uuid, p_event uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior text := coalesce(current_setting('app.events_tenant', true), ''); ev public.events;
BEGIN
  IF actor IS NULL OR p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid THEN RETURN 'not_found'; END IF;
  PERFORM 1 FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor AND public.access_role(p_tenant, actor, 'settings', m.role_id) = 'owner' FOR SHARE;
  IF NOT FOUND THEN RETURN 'not_owner'; END IF;
  IF public.ministry_closing(p_tenant) THEN RETURN 'closing'; END IF;
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  SELECT * INTO ev FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event FOR UPDATE;
  IF NOT FOUND OR ev.status <> 'cancelled' OR ev.cancelled_by_closing_at IS NULL THEN
    PERFORM set_config('app.events_tenant', prior, true);
    RETURN 'not_found';
  END IF;
  IF ev.ends_at <= now() THEN
    PERFORM set_config('app.events_tenant', prior, true);
    RETURN 'past';
  END IF;
  UPDATE public.events SET status = 'published', cancelled_by_closing_at = NULL, cancel_message = NULL, version = version + 1, updated_at = now()
    WHERE tenant_id = p_tenant AND id = p_event;
  PERFORM set_config('app.event_notice', p_tenant::text, true);
  INSERT INTO public.event_notices (tenant_id, recipient_user_id, event_id, group_key, kind)
    SELECT p_tenant, r.user_id, p_event, p_event, 'restored' FROM public.event_rsvps r
      WHERE r.tenant_id = p_tenant AND r.event_id = p_event AND r.state IN ('going', 'maybe', 'waitlisted') AND r.user_id IS DISTINCT FROM actor
    ON CONFLICT (tenant_id, recipient_user_id, group_key) WHERE read_at IS NULL DO UPDATE SET event_id = excluded.event_id, kind = excluded.kind, created_at = now();
  PERFORM set_config('app.event_notice', '', true);
  PERFORM set_config('app.events_tenant', prior, true);
  RETURN 'done';
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.event_restore_after_closing(uuid,uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.event_restore_after_closing(uuid,uuid) TO harvest_app;
