CREATE TABLE "volunteer_invitations" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"role_id" uuid NOT NULL,
	"slot_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"email" text,
	"token_hash" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responded_at" timestamp with time zone,
	"send_count" integer DEFAULT 0 NOT NULL,
	"accepted_by" text,
	CONSTRAINT "volunteer_invitations_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "volunteer_invitations_token" UNIQUE("token_hash"),
	CONSTRAINT "volunteer_invitation_email" CHECK (("volunteer_invitations"."status" = 'pending') = ("volunteer_invitations"."email" is not null) and "volunteer_invitations"."email" = lower("volunteer_invitations"."email") and length("volunteer_invitations"."email") between 3 and 254),
	CONSTRAINT "volunteer_invitation_slots" CHECK (cardinality("volunteer_invitations"."slot_ids") <= 20 and "volunteer_invitations"."send_count" between 0 and 4),
	"invited_member_id" text,
	CONSTRAINT "volunteer_invitation_member" CHECK ("volunteer_invitations"."invited_member_id" is null or "volunteer_invitations"."status" = 'pending')
);
--> statement-breakpoint
CREATE TABLE "volunteer_invite_blocks" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"account_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "volunteer_invite_blocks_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "volunteer_invite_blocks_account" UNIQUE("tenant_id","account_id")
);
--> statement-breakpoint
ALTER TABLE "volunteers" DROP CONSTRAINT "volunteer_person";--> statement-breakpoint
ALTER TABLE "volunteer_assignments" DROP CONSTRAINT "volunteer_assignments_tenant_id_user_id_workspace_members_tenant_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "volunteer_availability" DROP CONSTRAINT "volunteer_availability_tenant_id_user_id_workspace_members_tenant_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "volunteer_requests" DROP CONSTRAINT "volunteer_requests_tenant_id_user_id_workspace_members_tenant_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "volunteers" ADD COLUMN "account_id" text;--> statement-breakpoint
ALTER TABLE "volunteer_invitations" ADD CONSTRAINT "volunteer_invitations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "volunteer_invitations" ADD CONSTRAINT "volunteer_invitations_accepted_by_users_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "volunteer_invitations" ADD CONSTRAINT "volunteer_invitations_invited_member_id_users_id_fk" FOREIGN KEY ("invited_member_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "volunteer_invitations" ADD CONSTRAINT "volunteer_invitations_role_fk" FOREIGN KEY ("tenant_id","role_id") REFERENCES "public"."volunteer_roles"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "volunteer_invite_blocks" ADD CONSTRAINT "volunteer_invite_blocks_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "volunteer_invite_blocks" ADD CONSTRAINT "volunteer_invite_blocks_account_id_users_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "volunteer_invitations_open" ON "volunteer_invitations" USING btree ("tenant_id","role_id","email",coalesce("invited_member_id", '')) WHERE "volunteer_invitations"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "volunteer_invitations_email_idx" ON "volunteer_invitations" USING btree ("email") WHERE "volunteer_invitations"."status" = 'pending';--> statement-breakpoint
ALTER TABLE "volunteer_assignments" ADD CONSTRAINT "volunteer_assignments_account_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "volunteer_availability" ADD CONSTRAINT "volunteer_availability_account_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "volunteer_requests" ADD CONSTRAINT "volunteer_requests_account_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "volunteers" ADD CONSTRAINT "volunteers_account_id_users_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "volunteer_assignments_user_idx" ON "volunteer_assignments" USING btree ("user_id") WHERE "volunteer_assignments"."user_id" is not null;--> statement-breakpoint
CREATE INDEX "volunteers_account_idx" ON "volunteers" USING btree ("account_id") WHERE "volunteers"."account_id" is not null;--> statement-breakpoint
-- Before one-open-record-per-person can hold: a person already twice on a team keeps the oldest record open; the later ones end the day before
-- they began (notes kept, never counted). Pending shift swaps are cancelled: swaps stop with this change. Nothing is deleted.
DO $$ BEGIN
  EXECUTE format('CREATE POLICY serving_backfill ON public.volunteers TO %I USING (true) WITH CHECK (true)', current_user);
  EXECUTE format('CREATE POLICY serving_backfill ON public.volunteer_requests TO %I USING (true) WITH CHECK (true)', current_user);
END $$;--> statement-breakpoint
UPDATE public.volunteers k SET leader = true WHERE k.end_date IS NULL AND NOT k.leader AND EXISTS (
  SELECT 1 FROM public.volunteers o WHERE o.tenant_id = k.tenant_id AND o.role_id = k.role_id AND o.end_date IS NULL AND o.leader
    AND coalesce(o.user_id, o.contact_id::text) = coalesce(k.user_id, k.contact_id::text) AND (o.start_date, o.id) > (k.start_date, k.id));--> statement-breakpoint
UPDATE public.volunteers v SET end_date = v.start_date - 1 WHERE v.end_date IS NULL AND EXISTS (
  SELECT 1 FROM public.volunteers o WHERE o.tenant_id = v.tenant_id AND o.role_id = v.role_id AND o.end_date IS NULL
    AND coalesce(o.user_id, o.contact_id::text) = coalesce(v.user_id, v.contact_id::text) AND (o.start_date, o.id) < (v.start_date, v.id));--> statement-breakpoint
UPDATE public.volunteer_requests SET state = 'cancelled' WHERE kind = 'swap' AND state = 'pending';--> statement-breakpoint
DROP POLICY serving_backfill ON public.volunteers;--> statement-breakpoint
DROP POLICY serving_backfill ON public.volunteer_requests;--> statement-breakpoint
CREATE UNIQUE INDEX "volunteers_open_user" ON "volunteers" USING btree ("tenant_id","role_id","user_id") WHERE "volunteers"."end_date" is null and "volunteers"."user_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "volunteers_open_contact" ON "volunteers" USING btree ("tenant_id","role_id","contact_id") WHERE "volunteers"."end_date" is null and "volunteers"."contact_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "volunteers_open_account" ON "volunteers" USING btree ("tenant_id","role_id","account_id") WHERE "volunteers"."end_date" is null and "volunteers"."account_id" is not null;--> statement-breakpoint
ALTER TABLE "volunteers" ADD CONSTRAINT "volunteer_person" CHECK (num_nonnulls("volunteers"."user_id", "volunteers"."contact_id", "volunteers"."account_id") = 1);
--> statement-breakpoint
-- 0294: invite to serve. Someone invited by address sees only their own serving and never becomes a ministry member. Invitees have no table access
-- at all: they act through the definer functions below, each of which takes the person from app.user_id and answers "missing" for anything else.
-- Lock order everywhere: the account row, then the ministry's roster lock, then the invitation, then records and shifts.
ALTER TABLE public.volunteer_invitations ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.volunteer_invitations FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.volunteer_invite_blocks ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.volunteer_invite_blocks FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.volunteer_invitations, public.volunteer_invite_blocks FROM PUBLIC;--> statement-breakpoint
CREATE POLICY volunteer_invitations_staff ON public.volunteer_invitations TO harvest_app
  USING (public.volunteer_role(tenant_id) IN ('owner', 'admin')) WITH CHECK (public.volunteer_role(tenant_id) IN ('owner', 'admin'));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.volunteer_invitations TO harvest_app;--> statement-breakpoint
DO $$
DECLARE me constant text := 'nullif(current_setting(''app.user_id'', true), '''')';
  scope constant text := 'tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid AND EXISTS (SELECT FROM public.volunteer_roster_grants g
    WHERE g.backend = pg_backend_pid() AND g.transaction = pg_current_xact_id_if_assigned()::text)';
BEGIN
  -- The owner of these functions reads the caller's own rows in any ministry, to find which ministries to look in, and nothing else by that rule.
  EXECUTE format('CREATE POLICY serving_own ON public.volunteers FOR SELECT TO %I USING (user_id = %s OR account_id = %s)', current_user, me, me);
  EXECUTE format('CREATE POLICY serving_own ON public.volunteer_assignments FOR SELECT TO %I USING (user_id = %s)', current_user, me);
  EXECUTE format('CREATE POLICY serving_own ON public.volunteer_invitations FOR SELECT TO %I USING (accepted_by = %s OR invited_member_id = %s
    OR (status = ''pending'' AND email = (SELECT lower(u.email) FROM public.users u WHERE u.id = %s)))', current_user, me, me, me);
  EXECUTE format('CREATE POLICY serving_own ON public.volunteer_invite_blocks FOR SELECT TO %I USING (account_id = %s)', current_user, me);
  EXECUTE format('CREATE POLICY serving_own ON public.volunteer_availability FOR SELECT TO %I USING (user_id = %s)', current_user, me);
  EXECUTE format('CREATE POLICY serving_own ON public.volunteer_requests FOR SELECT TO %I USING (user_id = %s)', current_user, me);
  EXECUTE format('CREATE POLICY serving_scoped ON public.volunteer_invitations TO %I USING (%s) WITH CHECK (%s)', current_user, scope, scope);
  EXECUTE format('CREATE POLICY serving_scoped ON public.volunteer_invite_blocks TO %I USING (%s) WITH CHECK (%s)', current_user, scope, scope);
END $$;--> statement-breakpoint
-- The signed-in account, locked so that deleting it or changing its address waits. The address only when verified.
CREATE FUNCTION public.serving_me(OUT id text, OUT email text) LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  SELECT u.id, CASE WHEN u.email_verified THEN lower(u.email) END INTO id, email FROM public.users u
    WHERE u.id = nullif(current_setting('app.user_id', true), '') AND u.email NOT LIKE 'deleted-%@deleted.invalid' FOR SHARE;
END $$;--> statement-breakpoint
CREATE FUNCTION public.serving_enter(p_tenant uuid, p_lock boolean) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  IF p_lock THEN PERFORM pg_advisory_xact_lock(hashtextextended('volunteer:' || p_tenant::text, 0)); END IF;
  INSERT INTO public.volunteer_roster_grants VALUES (pg_backend_pid(), pg_current_xact_id()::text, p_tenant);
END $$;--> statement-breakpoint
CREATE FUNCTION public.serving_exit(p_previous text) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  DELETE FROM public.volunteer_roster_grants WHERE backend = pg_backend_pid();
  PERFORM set_config('app.tenant_id', coalesce(p_previous, ''), true);
END $$;--> statement-breakpoint
CREATE FUNCTION public.serving_today(p_tenant uuid) RETURNS date LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (now() AT TIME ZONE coalesce((SELECT w.time_zone FROM public.workspaces w WHERE w.tenant_id = p_tenant), 'UTC'))::date
$$;--> statement-breakpoint
-- Everything the signed-in person may see about their own serving: pending invitations to their verified address, and per ministry their teams,
-- coming shifts and unavailable dates. No other volunteer, no note, no count of places, no contact data.
CREATE FUNCTION public.serving_mine() RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); previous text := current_setting('app.tenant_id', true);
  prior jsonb; me record; tenant uuid; today date; ministry text; zone text; member boolean; teams jsonb; shifts jsonb; dates jsonb; found jsonb;
  invitations jsonb := '[]'; ministries jsonb := '[]';
BEGIN
  prior := public.blog_scope_clear(); PERFORM public.account_self_reset(); PERFORM set_config('app.user_id', coalesce(actor, ''), true);
  SELECT * INTO me FROM public.serving_me();
  IF me.id IS NOT NULL THEN
    FOR tenant IN SELECT v.tenant_id FROM public.volunteers v WHERE v.user_id = me.id OR v.account_id = me.id
      UNION SELECT a.tenant_id FROM public.volunteer_assignments a WHERE a.user_id = me.id
      UNION SELECT i.tenant_id FROM public.volunteer_invitations i WHERE i.status = 'pending' AND i.email = me.email AND i.expires_at > now()
      ORDER BY 1 LOOP
      PERFORM public.serving_enter(tenant, false);
      today := public.serving_today(tenant);
      SELECT w.name, w.time_zone INTO ministry, zone FROM public.workspaces w WHERE w.tenant_id = tenant;
      member := EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = tenant AND m.user_id = me.id);
      SELECT coalesce(jsonb_agg(jsonb_build_object('roleId', r.id, 'name', r.name) ORDER BY r.name, r.id), '[]') INTO teams FROM public.volunteer_roles r
        WHERE r.tenant_id = tenant AND NOT r.archived AND EXISTS (SELECT 1 FROM public.volunteers v WHERE v.tenant_id = tenant AND v.role_id = r.id
          AND (v.user_id = me.id OR v.account_id = me.id) AND (v.end_date IS NULL OR (v.end_date >= today AND v.end_date >= v.start_date)));
      SELECT coalesce(jsonb_agg(jsonb_build_object('assignmentId', a.id, 'slotId', s.id, 'roleId', r.id, 'team', r.name, 'title', s.title,
          'startsAt', s.starts_at, 'endsAt', s.ends_at, 'declineRequested', EXISTS (SELECT 1 FROM public.volunteer_requests q WHERE q.tenant_id = tenant
            AND q.slot_id = s.id AND q.user_id = me.id AND q.state = 'pending')) ORDER BY s.starts_at, a.id), '[]') INTO shifts
        FROM public.volunteer_assignments a
        JOIN public.volunteer_slots s ON s.tenant_id = a.tenant_id AND s.id = a.slot_id
        JOIN public.volunteer_roles r ON r.tenant_id = a.tenant_id AND r.id = a.role_id AND NOT r.archived
        WHERE a.tenant_id = tenant AND a.user_id = me.id AND s.ends_at > now()
          -- Without a membership, only teams the person still serves in.
          AND (member OR teams @> jsonb_build_array(jsonb_build_object('roleId', r.id)));
      SELECT coalesce(jsonb_agg(x.unavailable_date ORDER BY x.unavailable_date), '[]') INTO dates FROM public.volunteer_availability x
        WHERE x.tenant_id = tenant AND x.user_id = me.id AND x.unavailable_date >= today;
      IF teams <> '[]'::jsonb OR shifts <> '[]'::jsonb THEN
        ministries := ministries || jsonb_build_array(jsonb_build_object('ministryId', tenant, 'ministryName', ministry, 'timeZone', zone, 'member', member, 'teams', teams, 'shifts', shifts, 'unavailable', dates));
      END IF;
      -- An address invitation and a by-member one for the same team show as one, with the shifts of both.
      SELECT coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'ministryId', tenant, 'ministryName', ministry, 'timeZone', zone, 'team', r.name,
          'invitedBy', coalesce((SELECT nullif(u.name, '') FROM public.users u WHERE u.id = n.created_by), ''), 'expiresAt', n.expires_at,
          'shifts', (SELECT coalesce(jsonb_agg(jsonb_build_object('slotId', s.id, 'title', s.title, 'startsAt', s.starts_at, 'endsAt', s.ends_at) ORDER BY s.starts_at), '[]')
            FROM public.volunteer_slots s WHERE s.tenant_id = tenant AND s.role_id = n.role_id AND s.starts_at > now() AND EXISTS (SELECT 1 FROM public.volunteer_invitations x
              WHERE x.tenant_id = tenant AND x.role_id = n.role_id AND x.status = 'pending' AND x.email = me.email AND x.expires_at > now() AND s.id = ANY(x.slot_ids))))
          ORDER BY n.created_at, n.id), '[]') INTO found
        FROM (SELECT DISTINCT ON (i.role_id) i.* FROM public.volunteer_invitations i
          WHERE i.tenant_id = tenant AND i.status = 'pending' AND i.email = me.email AND i.expires_at > now() ORDER BY i.role_id, i.created_at DESC, i.id) n
        JOIN public.volunteer_roles r ON r.tenant_id = n.tenant_id AND r.id = n.role_id AND NOT r.archived
        WHERE NOT EXISTS (SELECT 1 FROM public.volunteer_invite_blocks b WHERE b.tenant_id = tenant AND b.account_id = me.id);
      invitations := invitations || found;
      PERFORM public.serving_exit(previous);
    END LOOP;
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN jsonb_build_object('invitations', invitations, 'ministries', ministries);
END $$;--> statement-breakpoint
-- Accept or decline one invitation. p_action: 'accept', 'decline' or 'block' (decline and never be invited by this ministry again).
CREATE FUNCTION public.serving_respond(p_invitation uuid, p_action text, p_adult boolean) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); previous text := current_setting('app.tenant_id', true);
  prior jsonb; me record; tenant uuid; invitation public.volunteer_invitations; today date; member boolean; record public.volunteers;
  slot public.volunteer_slots; invited uuid[]; got jsonb := '[]'; result jsonb := '{"outcome":"missing"}';
BEGIN
  prior := public.blog_scope_clear(); PERFORM public.account_self_reset(); PERFORM set_config('app.user_id', coalesce(actor, ''), true);
  SELECT * INTO me FROM public.serving_me();
  SELECT i.tenant_id INTO tenant FROM public.volunteer_invitations i WHERE i.id = p_invitation AND i.status = 'pending' AND i.email = me.email;
  IF tenant IS NOT NULL AND p_action IN ('accept', 'decline', 'block') THEN
    PERFORM public.serving_enter(tenant, true);
    <<operation>>
    BEGIN
      SELECT * INTO invitation FROM public.volunteer_invitations i WHERE i.tenant_id = tenant AND i.id = p_invitation FOR UPDATE;
      IF invitation.status IS DISTINCT FROM 'pending' OR invitation.email IS DISTINCT FROM me.email OR invitation.expires_at <= clock_timestamp()
        OR NOT EXISTS (SELECT 1 FROM public.volunteer_roles r WHERE r.tenant_id = tenant AND r.id = invitation.role_id AND NOT r.archived)
        OR EXISTS (SELECT 1 FROM public.volunteer_invite_blocks b WHERE b.tenant_id = tenant AND b.account_id = me.id) THEN EXIT operation; END IF;
      IF p_action <> 'accept' THEN
        -- Every pending invitation to this address for the team goes with it; "don't invite me again" ends all of this ministry's.
        UPDATE public.volunteer_invitations SET status = 'declined', email = NULL, invited_member_id = NULL, responded_at = now()
          WHERE tenant_id = tenant AND status = 'pending' AND email = me.email AND (p_action = 'block' OR role_id = invitation.role_id);
        IF p_action = 'block' THEN INSERT INTO public.volunteer_invite_blocks (tenant_id, account_id) VALUES (tenant, me.id) ON CONFLICT (tenant_id, account_id) DO NOTHING; END IF;
        result := jsonb_build_object('outcome', 'ok', 'tenantId', tenant); EXIT operation;
      END IF;
      IF p_adult IS NOT TRUE THEN result := '{"outcome":"adult"}'; EXIT operation; END IF;
      today := public.serving_today(tenant);
      member := EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = tenant AND m.user_id = me.id);
      -- A member serves as a member; anyone else by their account. An existing current record is kept, never doubled.
      SELECT * INTO record FROM public.volunteers v WHERE v.tenant_id = tenant AND v.role_id = invitation.role_id
        AND (v.user_id = me.id OR v.account_id = me.id) AND (v.end_date IS NULL OR (v.end_date >= today AND v.end_date >= v.start_date))
        ORDER BY v.end_date DESC NULLS FIRST, v.id LIMIT 1 FOR UPDATE;
      IF record.id IS NULL THEN
        INSERT INTO public.volunteers (tenant_id, role_id, user_id, account_id, start_date)
          VALUES (tenant, invitation.role_id, CASE WHEN member THEN me.id END, CASE WHEN member THEN NULL ELSE me.id END, today);
      ELSIF record.end_date IS NOT NULL THEN
        UPDATE public.volunteers SET end_date = NULL WHERE tenant_id = tenant AND id = record.id;
      END IF;
      -- Each invited shift is checked again now. A full or past one is left out; accepting the team never fails for it.
      invited := ARRAY(SELECT DISTINCT shift FROM public.volunteer_invitations i, unnest(i.slot_ids) AS shift
        WHERE i.tenant_id = tenant AND i.role_id = invitation.role_id AND i.status = 'pending' AND i.email = me.email AND i.expires_at > clock_timestamp());
      FOR slot IN SELECT * FROM public.volunteer_slots s WHERE s.tenant_id = tenant AND s.id = ANY(invited) AND s.role_id = invitation.role_id
        AND s.starts_at > clock_timestamp() ORDER BY s.starts_at, s.id LOOP
        IF NOT EXISTS (SELECT 1 FROM public.volunteer_assignments a WHERE a.tenant_id = tenant AND a.slot_id = slot.id AND a.user_id = me.id)
          AND (SELECT count(*) FROM public.volunteer_assignments a WHERE a.tenant_id = tenant AND a.slot_id = slot.id) < slot.needed THEN
          INSERT INTO public.volunteer_assignments (tenant_id, slot_id, role_id, user_id) VALUES (tenant, slot.id, slot.role_id, me.id);
          got := got || to_jsonb(slot.id);
        END IF;
      END LOOP;
      UPDATE public.volunteer_invitations SET status = 'accepted', email = NULL, invited_member_id = NULL, responded_at = now(), accepted_by = me.id
        WHERE tenant_id = tenant AND role_id = invitation.role_id AND status = 'pending' AND email = me.email;
      result := jsonb_build_object('outcome', 'ok', 'tenantId', tenant, 'roleId', invitation.role_id, 'slotIds', got);
    END;
    PERFORM public.serving_exit(previous);
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN result;
END $$;--> statement-breakpoint
-- The person's own serving: leave a team, ask not to serve a shift (or take that back), and mark a date in one ministry.
CREATE FUNCTION public.serving_change(p_tenant uuid, p_action text, p_id uuid, p_date date) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); previous text := current_setting('app.tenant_id', true);
  prior jsonb; me record; today date; member boolean; freed record; result jsonb := '{"outcome":"missing"}';
BEGIN
  prior := public.blog_scope_clear(); PERFORM public.account_self_reset(); PERFORM set_config('app.user_id', coalesce(actor, ''), true);
  SELECT * INTO me FROM public.serving_me();
  IF me.id IS NOT NULL AND p_tenant IS NOT NULL AND p_action IN ('leave', 'decline', 'withdraw', 'away', 'available') THEN
    PERFORM public.serving_enter(p_tenant, true);
    <<operation>>
    BEGIN
      today := public.serving_today(p_tenant);
      member := EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = me.id);
      -- Every action needs a current tie to this ministry: a team the person serves in or, for a member, a shift of their own.
      IF NOT EXISTS (SELECT 1 FROM public.volunteers v WHERE v.tenant_id = p_tenant AND (v.user_id = me.id OR v.account_id = me.id)
          AND (v.end_date IS NULL OR (v.end_date >= today AND v.end_date >= v.start_date)))
        AND NOT (member AND EXISTS (SELECT 1 FROM public.volunteer_assignments a WHERE a.tenant_id = p_tenant AND a.user_id = me.id)) THEN EXIT operation; END IF;
      IF p_action = 'leave' THEN
        IF p_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.volunteers v WHERE v.tenant_id = p_tenant AND v.role_id = p_id AND (v.user_id = me.id OR v.account_id = me.id)
          AND (v.end_date IS NULL OR (v.end_date >= today AND v.end_date >= v.start_date))) THEN EXIT operation; END IF;
        UPDATE public.volunteers SET end_date = greatest(today - 1, start_date - 1), leader = false WHERE tenant_id = p_tenant AND role_id = p_id
          AND (user_id = me.id OR account_id = me.id) AND (end_date IS NULL OR end_date >= today);
        -- Coming shifts are freed, and the people who manage volunteers are told which.
        FOR freed IN DELETE FROM public.volunteer_assignments a USING public.volunteer_slots s
          WHERE a.tenant_id = p_tenant AND a.role_id = p_id AND a.user_id = me.id AND s.tenant_id = a.tenant_id AND s.id = a.slot_id AND s.starts_at > clock_timestamp()
          RETURNING a.slot_id LOOP
          UPDATE public.volunteer_requests SET state = 'cancelled' WHERE tenant_id = p_tenant AND slot_id = freed.slot_id AND user_id = me.id AND state = 'pending';
          INSERT INTO public.crm_notifications (tenant_id, recipient_user_id, actor_user_id, kind, volunteer_slot_id)
            SELECT p_tenant, m.user_id, me.id, 'volunteer_changed', freed.slot_id FROM public.workspace_members m WHERE m.tenant_id = p_tenant
              AND m.user_id <> me.id AND public.access_role(m.tenant_id, m.user_id, 'volunteers', m.role_id) IN ('owner', 'admin');
        END LOOP;
        result := '{"outcome":"ok"}';
      ELSIF p_action IN ('decline', 'withdraw') THEN
        IF NOT EXISTS (SELECT 1 FROM public.volunteer_assignments a JOIN public.volunteer_slots s ON s.tenant_id = a.tenant_id AND s.id = a.slot_id
          WHERE a.tenant_id = p_tenant AND a.slot_id = p_id AND a.user_id = me.id AND s.starts_at > clock_timestamp()) THEN EXIT operation; END IF;
        IF p_action = 'decline' THEN
          INSERT INTO public.volunteer_requests (tenant_id, slot_id, user_id, kind) VALUES (p_tenant, p_id, me.id, 'decline') ON CONFLICT DO NOTHING;
        ELSE
          UPDATE public.volunteer_requests SET state = 'cancelled' WHERE tenant_id = p_tenant AND slot_id = p_id AND user_id = me.id AND state = 'pending';
        END IF;
        result := '{"outcome":"ok"}';
      ELSE
        IF p_date IS NULL OR p_date < today THEN EXIT operation; END IF;
        IF p_action = 'away' THEN
          INSERT INTO public.volunteer_availability (tenant_id, user_id, unavailable_date) VALUES (p_tenant, me.id, p_date) ON CONFLICT DO NOTHING;
        ELSE
          DELETE FROM public.volunteer_availability WHERE tenant_id = p_tenant AND user_id = me.id AND unavailable_date = p_date;
        END IF;
        result := '{"outcome":"ok"}';
      END IF;
    END;
    PERFORM public.serving_exit(previous);
  END IF;
  PERFORM public.blog_scope_restore(prior);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.serving_me(), public.serving_enter(uuid, boolean), public.serving_exit(text), public.serving_today(uuid),
  public.serving_mine(), public.serving_respond(uuid, text, boolean), public.serving_change(uuid, text, uuid, date) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.serving_mine(), public.serving_respond(uuid, text, boolean), public.serving_change(uuid, text, uuid, date) TO harvest_app;--> statement-breakpoint
-- Joining a ministry turns serving by account into serving as a member, however the person joined. Leaving ends it.
CREATE FUNCTION public.serving_member_joined() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := current_setting('app.tenant_id', true); record public.volunteers;
BEGIN
  PERFORM public.serving_enter(NEW.tenant_id, true);
  FOR record IN SELECT * FROM public.volunteers v WHERE v.tenant_id = NEW.tenant_id AND v.account_id = NEW.user_id ORDER BY v.id FOR UPDATE LOOP
    IF record.end_date IS NULL AND EXISTS (SELECT 1 FROM public.volunteers u WHERE u.tenant_id = NEW.tenant_id AND u.role_id = record.role_id
      AND u.user_id = NEW.user_id AND u.end_date IS NULL) THEN
      DELETE FROM public.volunteers WHERE tenant_id = NEW.tenant_id AND id = record.id;
    ELSE
      UPDATE public.volunteers SET user_id = NEW.user_id, account_id = NULL WHERE tenant_id = NEW.tenant_id AND id = record.id;
    END IF;
  END LOOP;
  PERFORM public.serving_exit(previous);
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE FUNCTION public.serving_member_left() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := current_setting('app.tenant_id', true);
BEGIN
  -- What the membership's foreign keys used to remove with it. The roster records themselves still cascade.
  PERFORM public.serving_enter(OLD.tenant_id, true);
  DELETE FROM public.volunteer_requests WHERE tenant_id = OLD.tenant_id AND user_id = OLD.user_id;
  DELETE FROM public.volunteer_assignments WHERE tenant_id = OLD.tenant_id AND user_id = OLD.user_id;
  DELETE FROM public.volunteer_availability WHERE tenant_id = OLD.tenant_id AND user_id = OLD.user_id;
  PERFORM public.serving_exit(previous);
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.serving_member_joined(), public.serving_member_left() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER serving_member_joined AFTER INSERT ON public.workspace_members FOR EACH ROW EXECUTE FUNCTION public.serving_member_joined();--> statement-breakpoint
CREATE TRIGGER serving_member_left AFTER DELETE ON public.workspace_members FOR EACH ROW EXECUTE FUNCTION public.serving_member_left();--> statement-breakpoint
-- Roster notices are for members. Someone serving by account sees their shifts in Serving; no row is written for them and the guard is unchanged.
CREATE FUNCTION public.serving_notice_members_only() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = NEW.tenant_id AND m.user_id = NEW.recipient_user_id) THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER aa_serving_notice_members_only BEFORE INSERT ON public.crm_notifications
  FOR EACH ROW WHEN (NEW.kind LIKE 'volunteer\_%') EXECUTE FUNCTION public.serving_notice_members_only();--> statement-breakpoint
-- Deleting an account keeps its row, so nothing cascades: its records, shifts, dates, requests, blocks and invitations are removed here.
CREATE FUNCTION public.serving_account_erase(p_actor text, p_email text) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := current_setting('app.tenant_id', true); tenant uuid;
BEGIN
  FOR tenant IN SELECT v.tenant_id FROM public.volunteers v WHERE v.user_id = p_actor OR v.account_id = p_actor
    UNION SELECT a.tenant_id FROM public.volunteer_assignments a WHERE a.user_id = p_actor
    UNION SELECT i.tenant_id FROM public.volunteer_invitations i WHERE (i.status = 'pending' AND i.email = lower(p_email)) OR i.accepted_by = p_actor OR i.invited_member_id = p_actor
    UNION SELECT b.tenant_id FROM public.volunteer_invite_blocks b WHERE b.account_id = p_actor
    UNION SELECT d.tenant_id FROM public.volunteer_availability d WHERE d.user_id = p_actor
    UNION SELECT q.tenant_id FROM public.volunteer_requests q WHERE q.user_id = p_actor
    ORDER BY 1 LOOP
    PERFORM public.serving_enter(tenant, true);
    DELETE FROM public.volunteer_requests WHERE tenant_id = tenant AND user_id = p_actor;
    DELETE FROM public.volunteer_assignments WHERE tenant_id = tenant AND user_id = p_actor;
    DELETE FROM public.volunteer_availability WHERE tenant_id = tenant AND user_id = p_actor;
    DELETE FROM public.volunteers WHERE tenant_id = tenant AND account_id = p_actor;
    -- To the ministry this is an invitation that ended, like any other.
    UPDATE public.volunteer_invitations SET status = 'revoked', email = NULL, invited_member_id = NULL, responded_at = now()
      WHERE tenant_id = tenant AND status = 'pending' AND (email = lower(p_email) OR invited_member_id = p_actor);
    UPDATE public.volunteer_invitations SET accepted_by = NULL WHERE tenant_id = tenant AND accepted_by = p_actor;
    DELETE FROM public.volunteer_invite_blocks WHERE tenant_id = tenant AND account_id = p_actor;
    PERFORM public.serving_exit(previous);
  END LOOP;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.serving_account_erase(text, text) FROM PUBLIC, harvest_app;--> statement-breakpoint
-- Erasing a person also ends pending invitations to their addresses (a merge is not an erasure request).
CREATE FUNCTION public.serving_contact_erased() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := current_setting('app.tenant_id', true);
BEGIN
  IF coalesce(current_setting('app.merge_source', true), '') = OLD.id::text THEN RETURN NEW; END IF;
  PERFORM public.serving_enter(OLD.tenant_id, false);
  UPDATE public.volunteer_invitations SET status = 'revoked', email = NULL, invited_member_id = NULL, responded_at = now() WHERE tenant_id = OLD.tenant_id AND status = 'pending' AND email IN (
    SELECT lower(i.normalized_value) FROM (SELECT * FROM public.crm_opened_identifiers(OLD.tenant_id, OLD.id)
      UNION ALL SELECT * FROM public.crm_unsealed_identifiers(OLD.tenant_id, OLD.id)) i WHERE i.kind = 'email');
  PERFORM public.serving_exit(previous);
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.serving_contact_erased() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER serving_contact_erased BEFORE UPDATE OF erased_at ON public.contacts
  FOR EACH ROW WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL) EXECUTE FUNCTION public.serving_contact_erased();--> statement-breakpoint
-- "Don't invite me again" also holds the mail back. Leaders cannot read blocks, and the answer they get is the same either way.
CREATE FUNCTION public.serving_mail_blocked(p_tenant uuid, p_email text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := current_setting('app.tenant_id', true); blocked boolean;
BEGIN
  IF coalesce(public.volunteer_role(p_tenant), '') NOT IN ('owner', 'admin') THEN RETURN true; END IF;
  PERFORM public.serving_enter(p_tenant, false);
  blocked := EXISTS (SELECT 1 FROM public.volunteer_invite_blocks b JOIN public.users u ON u.id = b.account_id
    WHERE b.tenant_id = p_tenant AND u.email_verified AND lower(u.email) = p_email);
  PERFORM public.serving_exit(previous);
  RETURN blocked;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.serving_mail_blocked(uuid, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.serving_mail_blocked(uuid, text) TO harvest_app;--> statement-breakpoint
-- Someone without a membership keeps away dates only while they serve in that ministry: after the last team, by leaving or by being stopped,
-- they are removed. (A serving function already holds the ministry's grant, which must survive this.)
CREATE FUNCTION public.serving_dates_release() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := current_setting('app.tenant_id', true); entered boolean;
BEGIN
  entered := NOT EXISTS (SELECT 1 FROM public.volunteer_roster_grants g WHERE g.backend = pg_backend_pid() AND g.transaction = pg_current_xact_id_if_assigned()::text);
  IF entered THEN PERFORM public.serving_enter(NEW.tenant_id, false); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.volunteers v WHERE v.tenant_id = NEW.tenant_id AND (v.user_id = NEW.account_id OR v.account_id = NEW.account_id)
      AND (v.end_date IS NULL OR (v.end_date >= public.serving_today(NEW.tenant_id) AND v.end_date >= v.start_date))) THEN
    DELETE FROM public.volunteer_availability WHERE tenant_id = NEW.tenant_id AND user_id = NEW.account_id;
  END IF;
  IF entered THEN PERFORM public.serving_exit(previous); END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.serving_dates_release() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER serving_dates_release AFTER UPDATE OF end_date ON public.volunteers
  FOR EACH ROW WHEN (NEW.account_id IS NOT NULL AND NEW.end_date IS NOT NULL) EXECUTE FUNCTION public.serving_dates_release();--> statement-breakpoint
-- The daily clean-up (the shared retention worker): an invitation past its expiry loses its address even if no leader ever looks again, and away
-- dates go once a non-member's serving has run out by date.
DO $$
DECLARE
  def text := pg_get_functiondef('public.retention_rule_batch(text,integer)'::regprocedure);
  anchor constant text := '  WHEN ''retention_run_logs'' THEN';
  scope constant text := 'current_setting(''app.retention_jobs'', true) = ''on''';
  prior text := current_setting('app.retention_jobs', true);
BEGIN
  EXECUTE format('CREATE POLICY serving_sweep_read ON public.volunteer_invitations FOR SELECT TO %I USING (%s)', current_user, scope);
  EXECUTE format('CREATE POLICY serving_sweep_end ON public.volunteer_invitations FOR UPDATE TO %I USING (%s AND status = ''pending'' AND expires_at <= now())
    WITH CHECK (%s AND status = ''expired'' AND email IS NULL AND invited_member_id IS NULL)', current_user, scope, scope);
  EXECUTE format('CREATE POLICY serving_sweep_read ON public.volunteers FOR SELECT TO %I USING (%s)', current_user, scope);
  EXECUTE format('CREATE POLICY serving_sweep_read ON public.volunteer_availability FOR SELECT TO %I USING (%s)', current_user, scope);
  EXECUTE format('CREATE POLICY serving_sweep_delete ON public.volunteer_availability FOR DELETE TO %I USING (%s)', current_user, scope);
  IF length(def) - length(replace(def, anchor, '')) <> length(anchor) THEN
    RAISE EXCEPTION 'invite to serve: expected one retention rule anchor';
  END IF;
  EXECUTE replace(def, anchor, $rule$  WHEN 'serving_invitations' THEN
    WITH candidates AS (
      SELECT tenant_id, id FROM public.volunteer_invitations WHERE status = 'pending' AND expires_at <= now()
      ORDER BY expires_at, tenant_id, id LIMIT p_limit FOR UPDATE SKIP LOCKED
    )
    UPDATE public.volunteer_invitations i SET status = 'expired', email = NULL, invited_member_id = NULL FROM candidates c WHERE (i.tenant_id, i.id) = (c.tenant_id, c.id);
    GET DIAGNOSTICS anonymised = ROW_COUNT;
    -- A record by account means no membership. Two days' margin covers every ministry's time zone.
    WITH gone AS (
      SELECT d.ctid FROM public.volunteer_availability d
      WHERE EXISTS (SELECT 1 FROM public.volunteers v WHERE v.tenant_id = d.tenant_id AND v.account_id = d.user_id)
        AND NOT EXISTS (SELECT 1 FROM public.volunteers v WHERE v.tenant_id = d.tenant_id AND (v.account_id = d.user_id OR v.user_id = d.user_id)
          AND (v.end_date IS NULL OR (v.end_date >= current_date - 1 AND v.end_date >= v.start_date)))
      LIMIT p_limit
    )
    DELETE FROM public.volunteer_availability d USING gone g WHERE d.ctid = g.ctid;
    GET DIAGNOSTICS deleted = ROW_COUNT;
$rule$ || anchor);
  PERFORM set_config('app.retention_jobs', 'on', true);
  INSERT INTO public.retention_rule_status(rule, interval_hours) VALUES ('serving_invitations', 24);
  PERFORM set_config('app.retention_jobs', coalesce(prior, ''), true);
END $$;--> statement-breakpoint
-- "Only leaders see serving": the ministry-wide member rules give way to the person's own rows.
CREATE FUNCTION public.volunteer_own_role(p_tenant uuid, p_role uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.volunteers v WHERE v.tenant_id = p_tenant AND v.role_id = p_role AND v.user_id = nullif(current_setting('app.user_id', true), '')
      AND (v.end_date IS NULL OR v.end_date >= public.serving_today(p_tenant)))
    OR EXISTS (SELECT 1 FROM public.volunteer_assignments a WHERE a.tenant_id = p_tenant AND a.role_id = p_role AND a.user_id = nullif(current_setting('app.user_id', true), ''))
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.volunteer_own_role(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.volunteer_own_role(uuid, uuid) TO harvest_app;--> statement-breakpoint
ALTER POLICY volunteer_roles_read ON public.volunteer_roles USING (public.volunteer_reader(tenant_id) AND NOT archived AND public.volunteer_own_role(tenant_id, id));--> statement-breakpoint
ALTER POLICY volunteer_slots_read ON public.volunteer_slots USING (public.volunteer_reader(tenant_id) AND public.volunteer_slot_active(volunteer_slots)
  AND EXISTS (SELECT 1 FROM public.volunteer_assignments a WHERE a.tenant_id = volunteer_slots.tenant_id AND a.slot_id = volunteer_slots.id
    AND a.user_id = nullif(current_setting('app.user_id', true), '')));--> statement-breakpoint
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.volunteer_invitations FOR SELECT TO %I USING (current_setting('app.account_export', true) = 'on'
    AND accepted_by = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.volunteer_invite_blocks FOR SELECT TO %I USING (current_setting('app.account_export', true) = 'on'
    AND account_id = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
END $$;--> statement-breakpoint
ALTER POLICY export_personal_entry ON public.volunteers USING (current_setting('app.account_export', true) = 'on'
  AND (user_id = nullif(current_setting('app.user_id', true), '') OR account_id = nullif(current_setting('app.user_id', true), '')));--> statement-breakpoint
-- Changes to functions already in place. Each anchor must occur exactly the stated number of times.
CREATE FUNCTION pg_temp.serving_patch(p_target regprocedure, p_patches text[]) RETURNS void LANGUAGE plpgsql AS $$
DECLARE def text := pg_catalog.pg_get_functiondef(p_target); i integer; found integer; expected integer;
BEGIN
  FOR i IN 1 .. pg_catalog.array_length(p_patches, 1) / 3 LOOP
    expected := p_patches[3 * i]::integer;
    found := (pg_catalog.length(def) - pg_catalog.length(pg_catalog.replace(def, p_patches[3 * i - 2], ''))) / pg_catalog.length(p_patches[3 * i - 2]);
    IF found <> expected THEN RAISE EXCEPTION '%: patch % expected % occurrence(s), found %', p_target, i, expected, found; END IF;
    def := pg_catalog.replace(def, p_patches[3 * i - 2], p_patches[3 * i - 1]);
  END LOOP;
  EXECUTE def;
END $$;--> statement-breakpoint
SELECT pg_temp.serving_patch('public.volunteer_change(uuid,text,uuid,text,uuid,timestamptz)'::regprocedure, ARRAY[
  -- No self sign-up and no swaps.
  'is_staff := role IN (''owner'',''admin'');', 'is_staff := role IN (''owner'',''admin'');
  IF p_action IN (''signup'',''swap'',''accept_swap'',''decline_swap'') THEN
    PERFORM public.blog_scope_restore(prior);
    RETURN ''{"outcome":"missing"}'';
  END IF;', '1',
  'WHERE s.tenant_id = p_tenant AND (is_staff OR NOT r.archived)', 'WHERE s.tenant_id = p_tenant AND is_staff', '1',
  -- Someone serving by account is assigned like a member.
  'SELECT v.id, v.user_id INTO volunteer, person', 'SELECT v.id, coalesce(v.user_id, v.account_id) INTO volunteer, person', '1',
  '(person IS NOT NULL AND NOT EXISTS (', '(person IS NOT NULL AND NOT EXISTS (SELECT FROM public.volunteers w WHERE w.tenant_id = p_tenant AND w.role_id = slot.role_id
          AND w.account_id = person AND (w.end_date IS NULL OR w.end_date >= slot.service_date)) AND NOT EXISTS (', '1']);--> statement-breakpoint
SELECT pg_temp.serving_patch('public.account_delete(text)'::regprocedure, ARRAY[
  'UPDATE public.users SET name = '''', email', 'PERFORM public.serving_account_erase(actor, old_email);
  UPDATE public.users SET name = '''', email', '1']);--> statement-breakpoint
SELECT pg_temp.serving_patch('public.account_export()'::regprocedure, ARRAY[
  'FROM public.volunteers v WHERE v.user_id = actor', 'FROM public.volunteers v WHERE actor IN (v.user_id, v.account_id)', '1',
  'AND v.id = a.volunteer_id AND v.user_id = actor', 'AND v.id = a.volunteer_id AND actor IN (v.user_id, v.account_id)', '1',
  $q$SELECT 'volunteerRoles'$q$, $q$SELECT 'servingInvitations', coalesce(jsonb_agg(x ORDER BY created_at, id), '[]') FROM (
      SELECT i.created_at, i.id, jsonb_build_object('id', i.id, 'ministryId', i.tenant_id, 'roleId', i.role_id, 'status', i.status,
        'createdAt', i.created_at, 'expiresAt', i.expires_at, 'respondedAt', i.responded_at) x
      FROM public.volunteer_invitations i WHERE i.accepted_by = actor OR (i.status = 'pending' AND i.email =
        (SELECT lower(u.email) FROM public.users u WHERE u.id = actor AND u.email_verified)) ORDER BY i.created_at, i.id LIMIT cap + 1) q
    UNION ALL
    SELECT 'servingInvitationBlocks', coalesce(jsonb_agg(x ORDER BY tenant_id), '[]') FROM (
      SELECT b.tenant_id, jsonb_build_object('ministryId', b.tenant_id, 'createdAt', b.created_at) x
      FROM public.volunteer_invite_blocks b WHERE b.account_id = actor ORDER BY b.tenant_id LIMIT cap + 1) q
    UNION ALL
    SELECT 'volunteerRoles'$q$, '1']);--> statement-breakpoint
-- With one open record per person, a merge ends the older record before the newer one takes the survivor's id.
SELECT pg_temp.serving_patch('public.contact_links_move(uuid,uuid,uuid)'::regprocedure, ARRAY[
  'UPDATE public.volunteers SET contact_id = p_target, start_date = older.start_date', 'UPDATE public.volunteers SET end_date = greatest(today - 1, older.start_date - 1) WHERE tenant_id = p_tenant AND id = older.id;
        UPDATE public.volunteers SET contact_id = p_target, start_date = older.start_date', '1']);
--> statement-breakpoint
-- A write that overlaps the account's deletion is skipped, as for every other table deletion empties or detaches (0282).
DO $$ DECLARE pair text[]; BEGIN
  FOREACH pair SLICE 1 IN ARRAY ARRAY[
    ARRAY['volunteers','account_id'], ARRAY['volunteer_assignments','user_id'], ARRAY['volunteer_availability','user_id'], ARRAY['volunteer_requests','user_id'],
    ARRAY['volunteer_invite_blocks','account_id'], ARRAY['volunteer_invitations','accepted_by'], ARRAY['volunteer_invitations','invited_member_id']] LOOP
    PERFORM public.account_guard_table(('public.' || pair[1])::regclass, pair[2]);
  END LOOP;
END $$;
