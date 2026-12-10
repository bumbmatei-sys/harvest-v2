CREATE TABLE "event_checkin_actions" (
	"tenant_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"client_action_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"fingerprint" text NOT NULL,
	"record" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_checkin_actions_tenant_id_event_id_client_action_id_pk" PRIMARY KEY("tenant_id","event_id","client_action_id")
);
--> statement-breakpoint
CREATE TABLE "event_checkin_limits" (
	"tenant_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"staff_id" text NOT NULL,
	"requests" timestamp with time zone[] NOT NULL,
	CONSTRAINT "event_checkin_limits_tenant_id_event_id_staff_id_pk" PRIMARY KEY("tenant_id","event_id","staff_id")
);
--> statement-breakpoint
CREATE TABLE "event_pass_signing_key" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"secret" text DEFAULT gen_random_uuid()::text || gen_random_uuid()::text NOT NULL,
	CONSTRAINT "event_pass_signing_key_singleton" CHECK ("event_pass_signing_key"."singleton")
);
--> statement-breakpoint
ALTER TABLE "event_rsvps" ADD COLUMN "checkin_user_id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "event_rsvps" ADD COLUMN "pass_id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "event_rsvps" ADD COLUMN "checked_in_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "event_rsvps" ADD COLUMN "occurred_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "event_rsvps" ADD COLUMN "checked_in_by" text;--> statement-breakpoint
ALTER TABLE "event_rsvps" ADD COLUMN "checkin_undone_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "event_rsvps" ADD COLUMN "checkin_method" text;--> statement-breakpoint
ALTER TABLE "event_rsvps" ADD COLUMN "checkin_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "event_checkin_actions" ADD CONSTRAINT "event_checkin_actions_tenant_id_event_id_user_id_event_rsvps_tenant_id_event_id_user_id_fk" FOREIGN KEY ("tenant_id","event_id","user_id") REFERENCES "public"."event_rsvps"("tenant_id","event_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_checkin_limits" ADD CONSTRAINT "event_checkin_limits_staff_id_users_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_checkin_limits" ADD CONSTRAINT "event_checkin_limits_tenant_id_event_id_events_tenant_id_id_fk" FOREIGN KEY ("tenant_id","event_id") REFERENCES "public"."events"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_checkin_actions_rsvp" ON "event_checkin_actions" USING btree ("tenant_id","event_id","user_id");--> statement-breakpoint
CREATE INDEX "event_checkin_actions_retention" ON "event_checkin_actions" USING btree ("created_at","tenant_id","event_id","client_action_id");--> statement-breakpoint
ALTER TABLE "event_rsvps" ADD CONSTRAINT "event_rsvps_checked_in_by_users_id_fk" FOREIGN KEY ("checked_in_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_rsvps" ADD CONSTRAINT "event_rsvps_checkin_user" UNIQUE("tenant_id","event_id","checkin_user_id");--> statement-breakpoint
ALTER TABLE "event_rsvps" ADD CONSTRAINT "event_rsvps_pass" UNIQUE("tenant_id","event_id","pass_id");--> statement-breakpoint
ALTER TABLE "event_rsvps" ADD CONSTRAINT "event_rsvp_checkin" CHECK ("event_rsvps"."checkin_version" >= 0 and
    ("event_rsvps"."checked_in_at" is null) = ("event_rsvps"."checkin_method" is null) and
    ("event_rsvps"."checkin_method" is null or "event_rsvps"."checkin_method" in ('tap','qr')));
--> statement-breakpoint
DO $$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.discover_viewer_currency') || ',';
  addition constant text := quote_literal('app.checkin_event') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_get_functiondef(signature::regprocedure);
    IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN
      RAISE EXCEPTION 'event check-in: expected one scope anchor in %', signature;
    END IF;
    EXECUTE replace(definition, anchor, anchor || addition);
  END LOOP;
END $$;
--> statement-breakpoint
INSERT INTO public.event_pass_signing_key DEFAULT VALUES;
DO $$
DECLARE relation text;
  scope constant text := $scope$
    tenant_id = nullif(current_setting('app.events_tenant', true), '')::uuid
    AND event_id = nullif(current_setting('app.checkin_event', true), '')::uuid
  $scope$;
BEGIN
  FOREACH relation IN ARRAY ARRAY['event_checkin_actions', 'event_checkin_limits', 'event_pass_signing_key'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', relation);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, harvest_app', relation);
  END LOOP;
  FOREACH relation IN ARRAY ARRAY['event_checkin_actions', 'event_checkin_limits'] LOOP
    EXECUTE format('CREATE POLICY event_checkin_scope ON public.%I TO %I USING (%s) WITH CHECK (%s)',
      relation, current_user, scope, scope);
  END LOOP;
  EXECUTE format($policy$CREATE POLICY event_pass_key_scope ON public.event_pass_signing_key FOR SELECT TO %I
    USING (nullif(current_setting('app.checkin_event', true), '') IS NOT NULL)$policy$, current_user);
  EXECUTE format($policy$CREATE POLICY event_checkin_retention ON public.event_checkin_actions TO %I
    USING (session_user = 'harvest_worker' AND current_setting('app.retention_jobs', true) = 'on')
    WITH CHECK (false)$policy$, current_user);
END $$;
--> statement-breakpoint
-- Use the account definers' existing scopes. The export only reads the person's
-- RSVP, and erasure keeps other attendees' records while detaching the staff ID.
DO $$
DECLARE
  export_definition text := pg_get_functiondef('public.account_export()'::regprocedure);
  delete_definition text := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  export_anchor constant text := $anchor$'answer', r.state, 'createdAt', r.created_at, 'updatedAt', r.updated_at$anchor$;
  delete_anchor constant text := 'DELETE FROM public.workspace_members WHERE user_id = actor;';
  erasing constant text := 'public.account_erase_active()';
  actor constant text := $actor$nullif(current_setting('app.user_id', true), '')$actor$;
BEGIN
  EXECUTE format('CREATE POLICY account_erase_checkin_staff_read ON public.event_rsvps FOR SELECT TO %I
    USING (%s AND (checked_in_by = %s OR checked_in_by IS NULL))', current_user, erasing, actor);
  EXECUTE format('CREATE POLICY account_erase_checkin_staff_update ON public.event_rsvps FOR UPDATE TO %I
    USING (%s AND checked_in_by = %s) WITH CHECK (%s AND checked_in_by IS NULL)', current_user, erasing, actor, erasing);
  EXECUTE format('CREATE POLICY account_erase_checkin_limits_read ON public.event_checkin_limits FOR SELECT TO %I
    USING (%s AND staff_id = %s)', current_user, erasing, actor);
  EXECUTE format('CREATE POLICY account_erase_checkin_limits_delete ON public.event_checkin_limits FOR DELETE TO %I
    USING (%s AND staff_id = %s)', current_user, erasing, actor);

  IF length(export_definition) - length(replace(export_definition, export_anchor, '')) <> length(export_anchor) THEN
    RAISE EXCEPTION 'event check-in: expected one account export RSVP anchor';
  END IF;
  EXECUTE replace(export_definition, export_anchor,
    export_anchor || $fields$, 'checkedInAt', r.checked_in_at, 'checkinMethod', r.checkin_method$fields$);

  IF length(delete_definition) - length(replace(delete_definition, delete_anchor, '')) <> length(delete_anchor) THEN
    RAISE EXCEPTION 'event check-in: expected one account erase membership anchor';
  END IF;
  -- The person's own check-in ID and replay receipts already go with their RSVP.
  EXECUTE replace(delete_definition, delete_anchor, delete_anchor || $cleanup$
  UPDATE public.event_rsvps SET checked_in_by = NULL WHERE checked_in_by = actor;
  DELETE FROM public.event_checkin_limits WHERE staff_id = actor;$cleanup$);
END $$;
--> statement-breakpoint
-- Roster and check-in use the same permission predicate. Their callers hold a
-- share lock on the actor's workspace membership before calling it.
CREATE FUNCTION public.events_is_manager(p_tenant uuid, p_actor text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM public.workspace_members w
    WHERE w.tenant_id = p_tenant AND w.user_id = p_actor AND public.access_role(w.tenant_id, w.user_id, 'communities', w.role_id) IN ('owner', 'admin'))
$$;
REVOKE ALL ON FUNCTION public.events_is_manager(uuid, text) FROM PUBLIC, harvest_app;
DO $$
DECLARE definition text := pg_get_functiondef('public.events_perform(uuid,uuid,text,jsonb)'::regprocedure);
  anchor constant text := $anchor$is_manager:=EXISTS (SELECT FROM public.workspace_members w WHERE w.tenant_id=p_tenant AND w.user_id=actor AND public.access_role(w.tenant_id, w.user_id, 'communities', w.role_id) IN ('owner','admin'));$anchor$;
BEGIN
  IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN
    RAISE EXCEPTION 'event check-in: expected one roster permission anchor';
  END IF;
  EXECUTE replace(definition, anchor, 'is_manager:=public.events_is_manager(p_tenant,actor);');
END $$;
--> statement-breakpoint
-- A cancellation invalidates offline actions even if no check-in has been
-- applied yet. Keep attendance already recorded so a manager can still undo it.
CREATE FUNCTION public.event_checkin_rsvp_cancellation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  NEW.checkin_version := OLD.checkin_version + 1;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.event_checkin_rsvp_cancellation() FROM PUBLIC, harvest_app;
CREATE TRIGGER event_checkin_rsvp_cancellation BEFORE UPDATE OF state ON public.event_rsvps
  FOR EACH ROW WHEN (OLD.state <> 'not_going' AND NEW.state = 'not_going')
  EXECUTE FUNCTION public.event_checkin_rsvp_cancellation();
--> statement-breakpoint
-- Bind pgcrypto in its installed schema, including on hosted databases.
DO $$
DECLARE crypto_schema text;
BEGIN
  SELECT n.nspname INTO crypto_schema
  FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'pgcrypto';
  EXECUTE format($fn$
    CREATE FUNCTION public.event_pass_signature(p_tenant uuid, p_event uuid, p_claims text)
    RETURNS text LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $body$
      SELECT encode(%I.hmac(convert_to('event-pass:v1:' || p_tenant || ':' || p_event || ':' || p_claims, 'UTF8'),
        convert_to(k.secret, 'UTF8'), 'sha256'), 'hex')
      FROM public.event_pass_signing_key k WHERE k.singleton
    $body$
  $fn$, crypto_schema);
END $$;
REVOKE ALL ON FUNCTION public.event_pass_signature(uuid, uuid, text) FROM PUBLIC, harvest_app;
--> statement-breakpoint
-- Better Auth accounts may have text identifiers. Each RSVP has a stable UUID
-- for those accounts so every roster item can be sent back in a tap request.
CREATE FUNCTION public.event_checkin_user_id(p_rsvp public.event_rsvps)
RETURNS uuid LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN p_rsvp.user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    THEN p_rsvp.user_id::uuid ELSE p_rsvp.checkin_user_id END
$$;
REVOKE ALL ON FUNCTION public.event_checkin_user_id(public.event_rsvps) FROM PUBLIC, harvest_app;

CREATE FUNCTION public.event_checkin_record(p_rsvp public.event_rsvps, p_name text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('userId', public.event_checkin_user_id(p_rsvp), 'name', p_name,
    'rsvp', p_rsvp.state, 'checkedIn', p_rsvp.checked_in_at IS NOT NULL,
    'checkedInAt', to_char(p_rsvp.checked_in_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'method', p_rsvp.checkin_method, 'version', p_rsvp.checkin_version)
$$;
REVOKE ALL ON FUNCTION public.event_checkin_record(public.event_rsvps, text) FROM PUBLIC, harvest_app;
--> statement-breakpoint
CREATE FUNCTION public.event_checkin_apply(p_event public.events, p_actor text, p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  moment timestamptz := clock_timestamp();
  opens_at timestamptz := p_event.starts_at - interval '12 hours';
  closes_at timestamptz := p_event.ends_at + interval '12 hours';
  recent timestamptz[];
  previous public.event_checkin_actions;
  rsvp public.event_rsvps;
  action_id uuid; wanted text; base_version integer; device_at timestamptz;
  target uuid; token text; claims text[]; claim_body text; signature text;
  fingerprint text; method text; name text; projected jsonb; eligible boolean;
  invalid constant jsonb := '{"outcome":"invalid"}';
BEGIN
  -- The enclosing event row lock serializes requests, including RSVP writes.
  SELECT ARRAY(SELECT requested_at FROM unnest(l.requests) AS requested_at
      WHERE requested_at > moment - interval '1 minute') INTO recent
    FROM public.event_checkin_limits l
    WHERE (l.tenant_id, l.event_id, l.staff_id) = (p_event.tenant_id, p_event.id, p_actor);
  IF cardinality(recent) >= 120 THEN
    RETURN jsonb_build_object('outcome', 'limited', 'retryAfter',
      greatest(1, ceil(extract(epoch FROM recent[1] + interval '1 minute' - moment))::integer));
  END IF;
  INSERT INTO public.event_checkin_limits (tenant_id, event_id, staff_id, requests)
    VALUES (p_event.tenant_id, p_event.id, p_actor, array_append(recent, moment))
    ON CONFLICT (tenant_id, event_id, staff_id) DO UPDATE SET requests = excluded.requests;

  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_input->'clientActionId') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_input->'action') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_input->'baseVersion') IS DISTINCT FROM 'number'
    OR jsonb_typeof(p_input->'occurredAt') IS DISTINCT FROM 'string'
    OR (p_input ? 'userId') = (p_input ? 'passToken')
    OR (p_input ? 'userId' AND jsonb_typeof(p_input->'userId') IS DISTINCT FROM 'string')
    OR (p_input ? 'passToken' AND jsonb_typeof(p_input->'passToken') IS DISTINCT FROM 'string')
    OR p_input - ARRAY['clientActionId', 'action', 'baseVersion', 'occurredAt', 'userId', 'passToken'] <> '{}'::jsonb
  THEN RETURN invalid; END IF;
  BEGIN
    action_id := (p_input->>'clientActionId')::uuid;
    wanted := p_input->>'action';
    base_version := (p_input->>'baseVersion')::integer;
    device_at := (p_input->>'occurredAt')::timestamptz;
    target := (p_input->>'userId')::uuid;
    token := p_input->>'passToken';
    IF wanted NOT IN ('check_in', 'undo') OR base_version < 0 OR NOT isfinite(device_at) THEN RETURN invalid; END IF;
  EXCEPTION WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow OR numeric_value_out_of_range THEN
    RETURN invalid;
  END;
  fingerprint := encode(sha256(convert_to((p_input - 'clientActionId')::text, 'UTF8')), 'hex');
  SELECT * INTO previous FROM public.event_checkin_actions a
    WHERE (a.tenant_id, a.event_id, a.client_action_id) = (p_event.tenant_id, p_event.id, action_id);
  IF FOUND THEN
    IF previous.fingerprint <> fingerprint THEN RETURN '{"outcome":"action_id_reused"}'; END IF;
    INSERT INTO public.audit_logs(tenant_id, actor_id, action, target_id, metadata)
      VALUES (p_event.tenant_id, p_actor, 'events.checkin.replay', p_event.id::text,
        jsonb_build_object('userId', previous.record->'userId', 'clientActionId', action_id));
    RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('status', 'replayed', 'record', previous.record));
  END IF;

  method := CASE WHEN token IS NULL THEN 'tap' ELSE 'qr' END;
  IF token IS NOT NULL THEN
    claims := regexp_match(token, '^([0-9a-f-]{36})\.([0-9]{1,10})\.(-?[0-9]{1,16})\.([0-9a-f]{64})$');
    IF claims IS NULL THEN RETURN '{"outcome":"pass_invalid"}'; END IF;
    claim_body := array_to_string(claims[1:3], '.');
    signature := public.event_pass_signature(p_event.tenant_id, p_event.id, claim_body);
    IF signature IS NULL OR public.event_pass_signature(p_event.tenant_id, p_event.id, 'compare:' || claims[4])
      IS DISTINCT FROM public.event_pass_signature(p_event.tenant_id, p_event.id, 'compare:' || signature)
    THEN RETURN '{"outcome":"pass_invalid"}'; END IF;
    IF floor(extract(epoch FROM moment) * 1000) >= claims[3]::bigint THEN RETURN '{"outcome":"pass_expired"}'; END IF;
  END IF;

  IF p_event.status <> 'published' OR moment < opens_at OR moment > closes_at THEN
    RETURN '{"outcome":"event_not_open"}';
  END IF;
  IF token IS NULL THEN
    SELECT r.* INTO rsvp FROM public.event_rsvps r
      WHERE (r.tenant_id, r.event_id) = (p_event.tenant_id, p_event.id)
        AND (r.checkin_user_id = target OR lower(r.user_id) = target::text)
        AND public.event_checkin_user_id(r) = target
      FOR UPDATE;
  ELSE
    SELECT r.* INTO rsvp FROM public.event_rsvps r
      WHERE (r.tenant_id, r.event_id, r.pass_id) = (p_event.tenant_id, p_event.id, claims[1]::uuid) FOR UPDATE;
  END IF;
  IF rsvp.user_id IS NULL THEN RETURN '{"outcome":"not_signed_up"}'; END IF;
  SELECT u.name INTO STRICT name FROM public.users u WHERE u.id = rsvp.user_id;

  IF base_version <> rsvp.checkin_version THEN
    INSERT INTO public.audit_logs(tenant_id, actor_id, action, target_id, metadata)
      VALUES (p_event.tenant_id, p_actor, 'events.checkin.conflict', p_event.id::text,
        jsonb_build_object('userId', public.event_checkin_user_id(rsvp), 'clientActionId', action_id));
    RETURN jsonb_build_object('outcome', 'conflict', 'data', jsonb_build_object('status', 'conflict',
      'current', public.event_checkin_record(rsvp, name),
      'attempted', jsonb_build_object('action', wanted, 'occurredAt', p_input->>'occurredAt')));
  END IF;
  eligible := public.events_still_admitted(rsvp.sources,
    public.events_sources(p_event.tenant_id, p_event.id, rsvp.user_id, moment), moment);
  IF token IS NOT NULL AND (rsvp.version <> claims[2]::bigint OR rsvp.state <> 'going' OR NOT eligible)
    THEN RETURN '{"outcome":"pass_invalid"}'; END IF;
  IF (rsvp.state = 'not_going' OR NOT eligible) AND NOT (wanted = 'undo' AND rsvp.checked_in_at IS NOT NULL)
    THEN RETURN '{"outcome":"not_signed_up"}'; END IF;

  UPDATE public.event_rsvps r SET
    checked_in_at = CASE WHEN wanted = 'check_in' THEN moment END,
    occurred_at = greatest(opens_at, least(device_at, moment)),
    checked_in_by = p_actor,
    checkin_undone_at = CASE WHEN wanted = 'undo' THEN moment END,
    checkin_method = CASE WHEN wanted = 'check_in' THEN method END,
    checkin_version = r.checkin_version + 1
    WHERE (r.tenant_id, r.event_id, r.user_id) = (p_event.tenant_id, p_event.id, rsvp.user_id)
    RETURNING r.* INTO rsvp;
  projected := public.event_checkin_record(rsvp, name);
  INSERT INTO public.event_checkin_actions(tenant_id, event_id, client_action_id, user_id, fingerprint, record, created_at)
    VALUES (p_event.tenant_id, p_event.id, action_id, rsvp.user_id, fingerprint, projected, moment);
  INSERT INTO public.audit_logs(tenant_id, actor_id, action, target_id, metadata)
    VALUES (p_event.tenant_id, p_actor, CASE WHEN wanted = 'undo' THEN 'events.checkin.undo' ELSE 'events.checkin.apply' END,
      p_event.id::text, jsonb_build_object('userId', public.event_checkin_user_id(rsvp), 'clientActionId', action_id));
  RETURN jsonb_build_object('outcome', 'ok', 'data', jsonb_build_object('status', 'applied', 'record', projected));
END $$;
REVOKE ALL ON FUNCTION public.event_checkin_apply(public.events, text, jsonb) FROM PUBLIC, harvest_app;
--> statement-breakpoint
CREATE FUNCTION public.event_checkin_perform(p_tenant uuid, p_event uuid, p_actor text, p_action text, p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  event public.events;
  rsvp public.event_rsvps;
  moment timestamptz;
  expires_at timestamptz;
  claims text;
  data jsonb;
  missing constant jsonb := '{"outcome":"not_found"}';
BEGIN
  IF p_action = 'pass' THEN
    -- Admission and RSVP use the same membership -> event lock order.
    PERFORM 1 FROM public.community_memberships m WHERE m.tenant_id = p_tenant AND m.user_id = p_actor
      ORDER BY m.community_id FOR SHARE;
  ELSE
    PERFORM 1 FROM public.workspace_members w WHERE w.tenant_id = p_tenant AND w.user_id = p_actor FOR SHARE;
    IF NOT public.events_is_manager(p_tenant, p_actor) THEN RETURN missing; END IF;
  END IF;

  IF p_action = 'apply' THEN
    SELECT e.* INTO event FROM public.events e WHERE (e.tenant_id, e.id) = (p_tenant, p_event) FOR UPDATE;
    IF NOT FOUND THEN RETURN missing; END IF;
    RETURN public.event_checkin_apply(event, p_actor, p_input);
  END IF;
  SELECT e.* INTO event FROM public.events e WHERE (e.tenant_id, e.id) = (p_tenant, p_event) FOR SHARE;
  IF NOT FOUND THEN RETURN missing; END IF;

  IF p_action = 'pass' THEN
    moment := clock_timestamp();
    expires_at := event.ends_at + interval '12 hours';
    IF event.status <> 'published' OR moment >= expires_at THEN RETURN missing; END IF;
    SELECT r.* INTO rsvp FROM public.event_rsvps r WHERE (r.tenant_id, r.event_id, r.user_id) = (p_tenant, p_event, p_actor);
    IF NOT FOUND OR rsvp.state <> 'going' OR NOT public.events_still_admitted(rsvp.sources,
      public.events_sources(p_tenant, p_event, p_actor, moment), moment) THEN RETURN missing; END IF;
    claims := rsvp.pass_id || '.' || rsvp.version || '.' || floor(extract(epoch FROM expires_at) * 1000)::bigint;
    data := jsonb_build_object('token', claims || '.' || public.event_pass_signature(p_tenant, p_event, claims),
      'expiresAt', to_char(expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
  ELSE
    WITH page AS (
      SELECT public.event_checkin_record(r, u.name) AS item, r.checkin_user_id AS cursor
      FROM public.event_rsvps r JOIN public.users u ON u.id = r.user_id
      WHERE (r.tenant_id, r.event_id) = (p_tenant, p_event)
        AND (p_input->>'after' IS NULL OR r.checkin_user_id > (p_input->>'after')::uuid)
        AND (coalesce(p_input->>'q', '') = '' OR strpos(lower(u.name), lower(p_input->>'q')) > 0)
      ORDER BY r.checkin_user_id LIMIT 101
    ), numbered AS (
      SELECT *, row_number() OVER (ORDER BY cursor) AS row_number FROM page
    ), counts AS (
      SELECT count(*) FILTER (WHERE checked_in_at IS NOT NULL) AS checked_in,
        count(*) FILTER (WHERE state = 'going') AS going
      FROM public.event_rsvps WHERE (tenant_id, event_id) = (p_tenant, p_event)
    )
    SELECT jsonb_build_object('items', coalesce(
        (SELECT jsonb_agg(item ORDER BY cursor) FROM numbered WHERE row_number <= 100), '[]'::jsonb),
      'nextCursor', CASE WHEN EXISTS (SELECT FROM numbered WHERE row_number = 101)
        THEN (SELECT cursor FROM numbered WHERE row_number = 100) END,
      'counts', jsonb_build_object('checkedIn', counts.checked_in, 'going', counts.going))
    INTO data FROM counts;
  END IF;
  RETURN jsonb_build_object('outcome', 'ok', 'data', data);
END $$;
REVOKE ALL ON FUNCTION public.event_checkin_perform(uuid, uuid, text, text, jsonb) FROM PUBLIC, harvest_app;

CREATE FUNCTION public.event_checkin_operate(p_tenant uuid, p_event uuid, p_action text, p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor text := nullif(current_setting('app.user_id', true), '');
  prior jsonb;
  outcome jsonb;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR p_event IS NULL OR p_action IS NULL
    OR p_action NOT IN ('list', 'apply', 'pass') THEN RETURN '{"outcome":"not_found"}'; END IF;
  prior := public.blog_scope_clear();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
  PERFORM set_config('app.checkin_event', p_event::text, true);
  outcome := public.event_checkin_perform(p_tenant, p_event, actor, p_action, p_input);
  PERFORM public.blog_scope_restore(prior);
  RETURN outcome;
END $$;
REVOKE ALL ON FUNCTION public.event_checkin_operate(uuid, uuid, text, jsonb) FROM PUBLIC, harvest_app;
GRANT EXECUTE ON FUNCTION public.event_checkin_operate(uuid, uuid, text, jsonb) TO harvest_app;
--> statement-breakpoint
-- The existing retention worker already provides bounded batches, monitoring
-- and a default-off switch. The new lane uses the submission's server time.
DO $$
DECLARE
  prior text := current_setting('app.retention_jobs', true);
  definition text := pg_get_functiondef('public.retention_rule_batch(text,integer)'::regprocedure);
  anchor constant text := $anchor$WHEN 'retention_run_logs' THEN$anchor$;
  addition constant text := $sql$WHEN 'event_checkin_actions' THEN
    WITH candidates AS (
      SELECT tenant_id, event_id, client_action_id FROM public.event_checkin_actions
      WHERE created_at <= now() - interval '90 days'
      ORDER BY created_at, tenant_id, event_id, client_action_id LIMIT p_limit FOR UPDATE SKIP LOCKED
    )
    DELETE FROM public.event_checkin_actions a USING candidates c
      WHERE (a.tenant_id, a.event_id, a.client_action_id) = (c.tenant_id, c.event_id, c.client_action_id);
    GET DIAGNOSTICS deleted = ROW_COUNT;
  $sql$;
BEGIN
  IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN
    RAISE EXCEPTION 'event check-in: expected one retention rule anchor';
  END IF;
  EXECUTE replace(definition, anchor, addition || anchor);
  PERFORM set_config('app.retention_jobs', 'on', true);
  INSERT INTO public.retention_rule_status(rule, interval_hours) VALUES ('event_checkin_actions', 24);
  PERFORM set_config('app.retention_jobs', coalesce(prior, ''), true);
END $$;
