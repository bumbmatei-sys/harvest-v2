-- Free plan, public ways in (founder, 25 Dec 2026). When a Free ministry passes its limit of people through a public form, the open forms keep working for
-- 30 more days, for at most 100 extra people, whichever ends first; then they say they are closed. Nothing sent is lost and nothing is charged. The period
-- belongs to the whole ministry and a new one starts only after it has been back at the limit or under for 30 days. Everything here does nothing unless the
-- server sets app.plan_intake (its plan switch, off in production).
CREATE TABLE "ministry_intake_grace" (
	"tenant_id" uuid PRIMARY KEY NOT NULL REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade,
	"free_limit" integer NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"warned_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"below_since" timestamp with time zone
);--> statement-breakpoint
CREATE TABLE "ministry_intake_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade,
	"recipient_user_id" text NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
	"kind" text NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ministry_intake_notice_kind" CHECK ("kind" in ('started','ending','ended'))
);--> statement-breakpoint
CREATE INDEX "ministry_intake_notices_recipient_idx" ON "ministry_intake_notices" USING btree ("tenant_id","recipient_user_id","created_at");--> statement-breakpoint
ALTER TABLE public.ministry_intake_grace ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ministry_intake_grace FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ministry_intake_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ministry_intake_notices FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.ministry_intake_grace, public.ministry_intake_notices FROM PUBLIC, harvest_app;
GRANT SELECT ON public.ministry_intake_notices TO harvest_app;
GRANT UPDATE (read_at) ON public.ministry_intake_notices TO harvest_app;--> statement-breakpoint
CREATE POLICY ministry_intake_notices_own ON public.ministry_intake_notices TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND recipient_user_id = nullif(current_setting('app.user_id', true), ''))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND recipient_user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
-- What the definers below read and write, as the functions' owner, only while they say so (app.plan_definer) and only for one ministry (app.tenant_id).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ministry_intake_grace','ministry_intake_notices'] LOOP
    EXECUTE format($p$CREATE POLICY plan_intake_definer ON public.%I TO %I USING (current_setting('app.plan_definer', true) = 'on') WITH CHECK (current_setting('app.plan_definer', true) = 'on')$p$, t, current_user);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['contacts','ministry_plans','workspace_members','community_memberships'] LOOP
    EXECUTE format($p$CREATE POLICY plan_intake_read ON public.%I FOR SELECT TO %I USING (current_setting('app.plan_definer', true) = 'on' AND tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$p$, t, current_user);
  END LOOP;
  -- Which ministry a public address belongs to, and nothing else of it.
  FOREACH t IN ARRAY ARRAY['crm_form_addresses','bio_pages','campaign_response_links','newsletter_signup_forms','communities'] LOOP
    EXECUTE format($p$CREATE POLICY plan_intake_lookup ON public.%I FOR SELECT TO %I USING (current_setting('app.plan_lookup', true) = 'on')$p$, t, current_user);
  END LOOP;
END $$;--> statement-breakpoint
CREATE FUNCTION public.ministry_intake_notify(p_tenant uuid, p_kind text, p_ends timestamptz) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO public.ministry_intake_notices (tenant_id, recipient_user_id, kind, ends_at)
    SELECT p_tenant, m.user_id, p_kind, p_ends FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.role_id = 'owner' AND public.access_role(m.tenant_id, m.user_id, 'plan', m.role_id) = 'owner'
$$;--> statement-breakpoint
-- What time has done to a period: the notice seven days before the end, and the end.
CREATE FUNCTION public.ministry_intake_settle(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE g public.ministry_intake_grace%ROWTYPE;
BEGIN
  SELECT * INTO g FROM public.ministry_intake_grace WHERE tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND OR g.ended_at IS NOT NULL THEN RETURN; END IF;
  -- Paid since the period started: nothing to warn about or to end.
  IF EXISTS (SELECT FROM public.ministry_plans p WHERE p.tenant_id = p_tenant AND (p.plan <> 'free' OR p.staff_override = 'all_features')) THEN RETURN; END IF;
  IF clock_timestamp() >= g.ends_at THEN
    UPDATE public.ministry_intake_grace SET ended_at = g.ends_at WHERE tenant_id = p_tenant;
    PERFORM public.ministry_intake_notify(p_tenant, 'ended', g.ends_at);
  ELSIF g.warned_at IS NULL AND clock_timestamp() >= g.ends_at - interval '7 days' THEN
    UPDATE public.ministry_intake_grace SET warned_at = clock_timestamp() WHERE tenant_id = p_tenant;
    PERFORM public.ministry_intake_notify(p_tenant, 'ending', g.ends_at);
  END IF;
END $$;--> statement-breakpoint
-- What one change to a ministry's people does to its period. Counted once for the whole statement, however many people it adds or removes.
CREATE FUNCTION public.ministry_intake_recount(target uuid, added boolean) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE wanted text := nullif(current_setting('app.plan_intake', true), '');
  previous_tenant text := coalesce(current_setting('app.tenant_id', true), ''); previous_definer text := coalesce(current_setting('app.plan_definer', true), '');
  g public.ministry_intake_grace%ROWTYPE; cap integer; people integer;
BEGIN
  PERFORM set_config('app.plan_definer', 'on', true);
  SELECT * INTO g FROM public.ministry_intake_grace WHERE tenant_id = target;
  IF g.tenant_id IS NOT NULL OR (added AND wanted IS NOT NULL) THEN
    PERFORM set_config('app.tenant_id', target::text, true);
    -- One at a time per ministry, so two answers on the last place make one period and one notice.
    PERFORM pg_advisory_xact_lock(hashtext('ministry_intake'), hashtext(target::text));
    SELECT * INTO g FROM public.ministry_intake_grace WHERE tenant_id = target FOR UPDATE;
    cap := coalesce(g.free_limit, wanted::integer);
    SELECT count(*)::integer INTO people FROM public.contacts c WHERE c.tenant_id = target AND c.erased_at IS NULL;
    IF added AND wanted IS NOT NULL AND people > wanted::integer
      AND NOT EXISTS (SELECT FROM public.ministry_plans p WHERE p.tenant_id = target AND (p.plan <> 'free' OR p.staff_override = 'all_features')) THEN
      PERFORM public.ministry_intake_settle(target);
      SELECT * INTO g FROM public.ministry_intake_grace WHERE tenant_id = target;
      IF g.tenant_id IS NULL OR (g.ended_at IS NOT NULL AND g.below_since <= clock_timestamp() - interval '30 days') THEN
        INSERT INTO public.ministry_intake_grace (tenant_id, free_limit, started_at, ends_at) VALUES (target, wanted::integer, clock_timestamp(), clock_timestamp() + interval '30 days')
          ON CONFLICT (tenant_id) DO UPDATE SET free_limit = excluded.free_limit, started_at = excluded.started_at, ends_at = excluded.ends_at, warned_at = NULL, ended_at = NULL, below_since = NULL;
        PERFORM public.ministry_intake_notify(target, 'started', clock_timestamp() + interval '30 days');
      ELSIF g.ended_at IS NULL AND people >= g.free_limit + 100 THEN
        UPDATE public.ministry_intake_grace SET ended_at = clock_timestamp() WHERE tenant_id = target;
        PERFORM public.ministry_intake_notify(target, 'ended', clock_timestamp());
      END IF;
    END IF;
    -- Since when the ministry has been back at its limit or under.
    UPDATE public.ministry_intake_grace SET below_since = CASE WHEN people <= cap THEN coalesce(below_since, clock_timestamp()) END WHERE tenant_id = target;
    PERFORM set_config('app.tenant_id', previous_tenant, true);
  END IF;
  PERFORM set_config('app.plan_definer', previous_definer, true);
END $$;--> statement-breakpoint
CREATE FUNCTION public.ministry_intake_contacts() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE target uuid;
BEGIN
  IF TG_LEVEL = 'ROW' THEN PERFORM public.ministry_intake_recount(NEW.tenant_id, false);
  ELSE
    FOR target IN SELECT DISTINCT tenant_id FROM changed ORDER BY 1 LOOP PERFORM public.ministry_intake_recount(target, TG_OP = 'INSERT'); END LOOP;
  END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER ministry_intake_people_added AFTER INSERT ON public.contacts REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.ministry_intake_contacts();--> statement-breakpoint
CREATE TRIGGER ministry_intake_people_removed AFTER DELETE ON public.contacts REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.ministry_intake_contacts();--> statement-breakpoint
CREATE TRIGGER ministry_intake_people_erased AFTER UPDATE OF erased_at ON public.contacts FOR EACH ROW WHEN (OLD.erased_at IS DISTINCT FROM NEW.erased_at) EXECUTE FUNCTION public.ministry_intake_contacts();--> statement-breakpoint
-- Whether the public way in behind an address is closed for now. Asked by the server before it shows or takes a form, only while its plan switch is on.
-- A form opened while it was open can still be sent for two hours after it closed: p_opened is when, as the server's signed mark says.
CREATE FUNCTION public.ministry_intake_closed(p_surface text, p_key text, p_opened timestamptz DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE target uuid; closed boolean := false; previous_tenant text := coalesce(current_setting('app.tenant_id', true), ''); previous_definer text := coalesce(current_setting('app.plan_definer', true), '');
BEGIN
  PERFORM set_config('app.plan_lookup', 'on', true);
  IF p_surface = 'form' THEN SELECT a.tenant_id INTO target FROM public.crm_form_addresses a WHERE a.slug = p_key AND a.retired_at IS NULL;
  ELSIF p_surface = 'bio' THEN SELECT b.tenant_id INTO target FROM public.bio_pages b WHERE b.handle = p_key;
  ELSIF p_surface = 'qr' THEN SELECT l.tenant_id INTO target FROM public.campaign_response_links l WHERE l.public_code = p_key;
  ELSIF p_surface = 'code' THEN SELECT l.tenant_id INTO target FROM public.campaign_response_links l WHERE l.short_code = p_key;
  ELSIF p_surface = 'signup' THEN SELECT s.tenant_id INTO target FROM public.newsletter_signup_forms s WHERE s.id::text = p_key;
  -- A signed-in ministry's own question, about itself only (an ad lead being turned into a person).
  ELSIF p_surface = 'ministry' AND p_key = previous_tenant THEN target := nullif(p_key, '')::uuid;
  END IF;
  PERFORM set_config('app.plan_lookup', '', true);
  IF target IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.plan_definer', 'on', true);
  PERFORM set_config('app.tenant_id', target::text, true);
  PERFORM public.ministry_intake_settle(target);
  SELECT EXISTS (SELECT FROM public.ministry_intake_grace g WHERE g.tenant_id = target AND g.ended_at IS NOT NULL
      AND NOT coalesce(g.below_since <= clock_timestamp() - interval '30 days', false)
      AND NOT coalesce(p_opened < g.ended_at AND clock_timestamp() < g.ended_at + interval '2 hours', false)
      AND (SELECT count(*) FROM public.contacts c WHERE c.tenant_id = target AND c.erased_at IS NULL) >= g.free_limit)
    AND NOT EXISTS (SELECT FROM public.ministry_plans p WHERE p.tenant_id = target AND (p.plan <> 'free' OR p.staff_override = 'all_features'))
    INTO closed;
  PERFORM set_config('app.tenant_id', previous_tenant, true);
  PERFORM set_config('app.plan_definer', previous_definer, true);
  RETURN closed;
END $$;--> statement-breakpoint
-- Whether one more person cannot join this community: its Free ministry has as many community members as its limit allows. Asked by the server on a
-- person's own join, only while its plan switch is on; the lock is the one every capacity check of this meter takes, so two joins cannot take one place.
CREATE FUNCTION public.ministry_community_full(p_slug text, p_limit integer) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE target uuid; answer boolean; actor text := nullif(current_setting('app.user_id', true), '');
  previous_tenant text := coalesce(current_setting('app.tenant_id', true), ''); previous_definer text := coalesce(current_setting('app.plan_definer', true), '');
BEGIN
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.plan_lookup', 'on', true);
  SELECT c.tenant_id INTO target FROM public.communities c WHERE c.slug = p_slug;
  PERFORM set_config('app.plan_lookup', '', true);
  IF target IS NULL OR actor IS NULL THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('ministry_plan_meter'), hashtext(target::text || ':communityMembers'));
  PERFORM set_config('app.plan_definer', 'on', true);
  PERFORM set_config('app.tenant_id', target::text, true);
  SELECT NOT EXISTS (SELECT FROM public.ministry_plans p WHERE p.tenant_id = target AND (p.plan <> 'free' OR p.staff_override = 'all_features'))
    AND NOT EXISTS (SELECT FROM public.community_memberships m WHERE m.tenant_id = target AND m.user_id = actor AND m.status = 'active')
    AND (SELECT count(DISTINCT m.user_id) FROM public.community_memberships m WHERE m.tenant_id = target AND m.status = 'active') >= p_limit INTO answer;
  PERFORM set_config('app.tenant_id', previous_tenant, true);
  PERFORM set_config('app.plan_definer', previous_definer, true);
  RETURN answer;
END $$;--> statement-breakpoint
-- The owner's own visit brings their ministry's notices up to date.
CREATE FUNCTION public.ministry_intake_tick() RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE target uuid := nullif(current_setting('app.tenant_id', true), '')::uuid; previous_definer text := coalesce(current_setting('app.plan_definer', true), '');
BEGIN
  IF target IS NULL THEN RETURN; END IF;
  PERFORM set_config('app.plan_definer', 'on', true);
  PERFORM public.ministry_intake_settle(target);
  PERFORM set_config('app.plan_definer', previous_definer, true);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.ministry_intake_notify(uuid,text,timestamptz), public.ministry_intake_settle(uuid), public.ministry_intake_contacts(), public.ministry_intake_recount(uuid,boolean), public.ministry_intake_closed(text,text,timestamptz), public.ministry_community_full(text,integer), public.ministry_intake_tick() FROM PUBLIC, harvest_app;
GRANT EXECUTE ON FUNCTION public.ministry_intake_closed(text,text,timestamptz), public.ministry_community_full(text,integer), public.ministry_intake_tick() TO harvest_app;--> statement-breakpoint
SELECT public.account_guard_table('public.ministry_intake_notices', 'recipient_user_id');--> statement-breakpoint
DO $$ DECLARE definition text; patched text;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $s$DELETE FROM public.ministry_intake_notices WHERE recipient_user_id = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing intake notice deletion anchor'; END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
-- The two flags that open rows to a definer are cleared at the other owner definers' entry, as theirs are (app.plan_intake is the server's and stays).
DO $$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.retention_jobs') || ',';
  addition constant text := quote_literal('app.plan_definer') || ',' || quote_literal('app.plan_lookup') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_get_functiondef(signature::regprocedure);
    IF length(definition) - length(replace(definition,anchor,'')) <> length(anchor) THEN
      RAISE EXCEPTION 'expected one owner scope anchor in %',signature;
    END IF;
    EXECUTE replace(definition,anchor,anchor || addition);
  END LOOP;
END $$;
