CREATE TABLE "inquiries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"church_id" uuid,
	"minister_id" uuid,
	"sender_id" text,
	"sender_tenant_id" uuid,
	"sender_name" text NOT NULL,
	"sender_email" text DEFAULT '' NOT NULL,
	"purpose" text,
	"role" text DEFAULT '' NOT NULL,
	"message" text NOT NULL,
	"starts_on" date,
	"ends_on" date,
	"online" boolean DEFAULT false NOT NULL,
	"place" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'sent' NOT NULL,
	"reply" text DEFAULT '' NOT NULL,
	"answered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"report_reason" text,
	"reported_at" timestamp with time zone,
	"report_resolved_at" timestamp with time zone,
	CONSTRAINT "inquiry_receiver" CHECK (("inquiries"."church_id" is null) <> ("inquiries"."minister_id" is null)),
	CONSTRAINT "inquiry_sender" CHECK (("inquiries"."minister_id" is not null) = ("inquiries"."sender_tenant_id" is not null) and ("inquiries"."church_id" is not null) = ("inquiries"."purpose" is not null)),
	CONSTRAINT "inquiry_shape" CHECK ("inquiries"."status" in ('sent','accepted','declined','withdrawn') and ("inquiries"."status" = 'withdrawn' or char_length("inquiries"."message") >= 1) and char_length("inquiries"."message") <= 1000 and char_length("inquiries"."reply") <= 1000 and char_length("inquiries"."role") <= 80 and char_length("inquiries"."place") <= 120 and ("inquiries"."ends_on" is null or "inquiries"."starts_on" <= "inquiries"."ends_on"))
);
--> statement-breakpoint
CREATE TABLE "inquiry_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"blocker_user_id" text,
	"blocker_tenant_id" uuid,
	"blocked_user_id" text,
	"blocked_tenant_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inquiry_block_pair" CHECK (("inquiry_blocks"."blocker_user_id" is not null and "inquiry_blocks"."blocked_tenant_id" is not null and "inquiry_blocks"."blocker_tenant_id" is null and "inquiry_blocks"."blocked_user_id" is null)
    or ("inquiry_blocks"."blocker_tenant_id" is not null and "inquiry_blocks"."blocked_user_id" is not null and "inquiry_blocks"."blocker_user_id" is null and "inquiry_blocks"."blocked_tenant_id" is null))
);
--> statement-breakpoint
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_church_id_workspaces_tenant_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_minister_id_minister_profiles_id_fk" FOREIGN KEY ("minister_id") REFERENCES "public"."minister_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_sender_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("sender_tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inquiry_blocks" ADD CONSTRAINT "inquiry_blocks_blocker_user_id_users_id_fk" FOREIGN KEY ("blocker_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inquiry_blocks" ADD CONSTRAINT "inquiry_blocks_blocker_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("blocker_tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inquiry_blocks" ADD CONSTRAINT "inquiry_blocks_blocked_user_id_users_id_fk" FOREIGN KEY ("blocked_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inquiry_blocks" ADD CONSTRAINT "inquiry_blocks_blocked_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("blocked_tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inquiries_one_open_invitation" ON "inquiries" USING btree ("sender_tenant_id","minister_id") WHERE "inquiries"."status" = 'sent' and "inquiries"."minister_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "inquiries_one_open_contact" ON "inquiries" USING btree ("sender_id","church_id") WHERE "inquiries"."status" = 'sent' and "inquiries"."church_id" is not null;--> statement-breakpoint
CREATE INDEX "inquiries_church" ON "inquiries" USING btree ("church_id","created_at");--> statement-breakpoint
CREATE INDEX "inquiries_minister" ON "inquiries" USING btree ("minister_id","created_at");--> statement-breakpoint
CREATE INDEX "inquiries_sender" ON "inquiries" USING btree ("sender_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inquiry_blocks_minister" ON "inquiry_blocks" USING btree ("blocker_user_id","blocked_tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inquiry_blocks_church" ON "inquiry_blocks" USING btree ("blocker_tenant_id","blocked_user_id");
--> statement-breakpoint
-- Inquiries (U06): one table for asking a listed church for contact or a visit, and for a verified church inviting a listed minister to serve.
-- Nothing is emailed or pushed. Every read and write goes through a definer that decides who is asking; nothing creates a CRM contact,
-- membership or assignment.
DO $$
DECLARE item record; original text; patched text; anchor text := '''app.community_stats_write''';
  replacement text := anchor || ',''app.inquiries''';
BEGIN
  FOR item IN SELECT unnest(ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()']) AS signature LOOP
    original := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(original, anchor, replacement);
    IF pg_catalog.length(patched) - pg_catalog.length(original) <> pg_catalog.length(replacement) - pg_catalog.length(anchor) THEN
      RAISE EXCEPTION 'Expected one reset insertion point in %', item.signature;
    END IF;
    EXECUTE patched;
  END LOOP;
END $$;
--> statement-breakpoint
DO $$
DECLARE relation text; definition text; patched text;
  open constant text := $r$current_setting('app.inquiries', true) = 'on'$r$;
  actor constant text := $a$nullif(current_setting('app.user_id', true), '')$a$;
  live constant text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$;
BEGIN
  FOREACH relation IN ARRAY ARRAY['inquiries', 'inquiry_blocks'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', relation);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, harvest_app', relation);
    EXECUTE format('CREATE POLICY through_definers ON public.%I TO %I USING (%s) WITH CHECK (%s)', relation, current_user, open, open);
    EXECUTE format($p$CREATE POLICY inquiry_retention ON public.%I TO %I
      USING (session_user = 'harvest_worker' AND current_setting('app.retention_jobs', true) = 'on') WITH CHECK (false)$p$, relation, current_user);
  END LOOP;
  -- Deleting an account: its own contact requests and blocks go; an invitation it wrote for a church stays the church's, without the person.
  EXECUTE format('CREATE POLICY inquiry_erase ON public.inquiries TO %I USING (%s AND (sender_id = %s OR sender_id IS NULL OR minister_id IN (SELECT m.id FROM public.minister_profiles m WHERE m.user_id = %s))) WITH CHECK (%s AND sender_id IS NULL)',
    current_user, live, actor, actor, live);
  EXECUTE format('CREATE POLICY inquiry_block_erase ON public.inquiry_blocks TO %I USING (%s AND (blocker_user_id = %s OR blocked_user_id = %s))', current_user, live, actor, actor);

  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'ministerProfile',$p$, $p$SELECT 'inquiries', public.inquiry_export()
    UNION ALL SELECT 'ministerProfile',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing inquiries export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  -- Before the profile goes: a profile kept because of a report must not keep what was sent to it.
  patched := replace(definition, 'DELETE FROM public.minister_reports WHERE reporter_id = actor;', $p$DELETE FROM public.inquiries WHERE minister_id IN (SELECT m.id FROM public.minister_profiles m WHERE m.user_id = actor);
  DELETE FROM public.inquiries WHERE sender_id = actor AND sender_tenant_id IS NULL;
  UPDATE public.inquiries SET sender_id = NULL, sender_email = '' WHERE sender_id = actor;
  DELETE FROM public.inquiry_blocks WHERE blocker_user_id = actor;
  DELETE FROM public.inquiry_blocks WHERE blocked_user_id = actor;
  DELETE FROM public.minister_reports WHERE reporter_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing inquiries deletion anchor'; END IF;
  EXECUTE patched;
END $$;
--> statement-breakpoint
-- The person's part of "your data": what they sent, what reached their minister profile, and whom they blocked. No other person's ids.
CREATE FUNCTION public.inquiry_export() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior text := current_setting('app.inquiries', true); result jsonb;
BEGIN
  PERFORM set_config('app.inquiries', 'on', true);
  SELECT coalesce(jsonb_agg(v.item), '[]') INTO result FROM (
    SELECT (to_jsonb(i) - (ARRAY['id','sender_id','report_reason','reported_at','report_resolved_at']
      -- An invitation is the church's: what happened to it afterwards is not part of the writer's own data.
      || CASE WHEN i.sender_tenant_id IS NULL THEN ARRAY[]::text[] ELSE ARRAY['reply','status','answered_at'] END)) || jsonb_build_object('kind', 'sent') AS item
      FROM public.inquiries i WHERE i.sender_id = actor
    UNION ALL SELECT (to_jsonb(i) - ARRAY['id','sender_id','sender_email','report_resolved_at']) || jsonb_build_object('kind', 'received') FROM public.inquiries i
      JOIN public.minister_profiles m ON m.id = i.minister_id WHERE m.user_id = actor
    UNION ALL SELECT jsonb_build_object('kind', 'block', 'ministryId', b.blocked_tenant_id, 'createdAt', b.created_at) FROM public.inquiry_blocks b WHERE b.blocker_user_id = actor) v;
  PERFORM set_config('app.inquiries', coalesce(prior, ''), true);
  RETURN result;
END $$;
--> statement-breakpoint
-- The ministry's public name when it is a verified, listed church and the caller is its owner or admin; otherwise null. Leaves the flags on.
CREATE FUNCTION public.inquiry_church_actor(p_tenant uuid) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); church boolean; allowed boolean; name text;
BEGIN
  IF p_tenant IS NULL OR actor IS NULL THEN RETURN NULL; END IF;
  church := public.minister_viewer(p_tenant);
  PERFORM set_config('app.inquiries', 'on', true);
  IF church IS DISTINCT FROM true THEN RETURN NULL; END IF;
  -- The role itself: access_role() reads a collaborator's "manage" grant as 'admin', and these messages are not theirs.
  SELECT m.role_id IN ('owner', 'admin') INTO allowed FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor;
  IF allowed IS DISTINCT FROM true THEN RETURN NULL; END IF;
  SELECT n.value #>> '{}' INTO name FROM public.ministry_profile_fields n WHERE n.tenant_id = p_tenant AND n.field = 'name' AND n.visibility = 'public';
  RETURN name;
END $$;
REVOKE ALL ON FUNCTION public.inquiry_church_actor(uuid) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION public.inquiry_close() RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM set_config('app.inquiries', '', true);
  PERFORM set_config('app.minister_directory_read', '', true);
  PERFORM set_config('app.church_directory_read', '', true);
END $$;
REVOKE ALL ON FUNCTION public.inquiry_close() FROM PUBLIC;
--> statement-breakpoint
-- A verified church invites a listed minister. 'unavailable' covers both "not accepting" and "blocked", so a block is never announced.
CREATE FUNCTION public.inquiry_invite(p_tenant uuid, p_minister uuid, p_input jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); church_name text; outcome text := 'missing'; target record;
BEGIN
  IF actor IS NULL OR NOT public.account_lock_present(actor) THEN RETURN outcome; END IF;
  church_name := public.inquiry_church_actor(p_tenant);
  IF church_name IS NOT NULL AND public.minister_card(p_minister, true) IS NOT NULL THEN
    -- One decision at a time for one church, so the daily limit cannot be raced past.
    PERFORM pg_advisory_xact_lock(hashtextextended('inquiry:' || p_tenant::text, 0));
    SELECT m.user_id, m.availability INTO target FROM public.minister_profiles m WHERE m.id = p_minister;
    IF target.availability = 'not_accepting' OR EXISTS (SELECT FROM public.inquiry_blocks b WHERE b.blocker_user_id = target.user_id AND b.blocked_tenant_id = p_tenant) THEN
      outcome := 'unavailable';
    ELSIF EXISTS (SELECT FROM public.inquiries i WHERE i.sender_tenant_id = p_tenant AND i.minister_id = p_minister AND i.status = 'sent') THEN
      outcome := 'pending';
    ELSIF (SELECT count(*) FROM public.inquiries i WHERE i.sender_tenant_id = p_tenant AND i.created_at > now() - interval '1 day') >= 10 THEN
      outcome := 'limited';
    ELSE
      INSERT INTO public.inquiries (minister_id, sender_id, sender_tenant_id, sender_name, role, message, starts_on, ends_on, online, place)
        VALUES (p_minister, actor, p_tenant, church_name, coalesce(p_input->>'role', ''), p_input->>'message',
          (p_input->>'startsOn')::date, (p_input->>'endsOn')::date, coalesce((p_input->>'online')::boolean, false), coalesce(p_input->>'place', ''));
      outcome := 'sent';
    END IF;
  END IF;
  PERFORM public.inquiry_close();
  RETURN outcome;
END $$;
--> statement-breakpoint
-- What the church sent. The minister's name only while the church can still see the profile.
CREATE FUNCTION public.inquiry_invitations(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  IF public.inquiry_church_actor(p_tenant) IS NOT NULL THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'ministerId', i.minister_id, 'name', public.minister_card(i.minister_id, true)->>'displayName',
      'role', i.role, 'message', i.message, 'startsOn', i.starts_on, 'endsOn', i.ends_on, 'online', i.online, 'place', i.place,
      'status', i.status, 'reply', i.reply, 'createdAt', i.created_at) ORDER BY i.created_at DESC, i.id), '[]')
    INTO result FROM (SELECT * FROM public.inquiries WHERE sender_tenant_id = p_tenant ORDER BY created_at DESC, id LIMIT 100) i;
  END IF;
  PERFORM public.inquiry_close();
  RETURN result;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.inquiry_withdraw(p_tenant uuid, p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE changed integer := 0;
BEGIN
  IF public.inquiry_church_actor(p_tenant) IS NOT NULL THEN
    UPDATE public.inquiries SET status = 'withdrawn', answered_at = now() WHERE id = p_id AND sender_tenant_id = p_tenant AND status = 'sent';
    GET DIAGNOSTICS changed = ROW_COUNT;
  END IF;
  PERFORM public.inquiry_close();
  RETURN changed > 0;
END $$;
--> statement-breakpoint
-- A signed-in person asks a listed church for contact or a visit. Their name is always shown; their address only when they say so.
CREATE FUNCTION public.inquiry_church_send(p_tenant uuid, p_purpose text, p_message text, p_share_email boolean, p_on date) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); outcome text := 'missing'; listed boolean; person record;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR NOT public.account_lock_present(actor) THEN RETURN outcome; END IF;
  SELECT u.name, u.email INTO person FROM public.users u WHERE u.id = actor;
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.church_directory_read', 'on', true);
  listed := public.church_directory_card(p_tenant) IS NOT NULL;
  PERFORM set_config('app.church_directory_read', '', true);
  PERFORM set_config('app.inquiries', 'on', true);
  IF listed THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('inquiry:' || actor, 0));
    -- A blocked person gets the answer anyone gets when a request cannot be delivered.
    IF EXISTS (SELECT FROM public.inquiry_blocks b WHERE b.blocker_tenant_id = p_tenant AND b.blocked_user_id = actor) THEN
      outcome := 'missing';
    ELSIF EXISTS (SELECT FROM public.inquiries i WHERE i.sender_id = actor AND i.church_id = p_tenant AND i.status = 'sent') THEN
      outcome := 'pending';
    ELSIF (SELECT count(*) FROM public.inquiries i WHERE i.sender_id = actor AND i.church_id IS NOT NULL AND i.created_at > now() - interval '1 day') >= 10 THEN
      outcome := 'limited';
    ELSE
      INSERT INTO public.inquiries (church_id, sender_id, sender_name, sender_email, purpose, message, starts_on)
        VALUES (p_tenant, actor, person.name, CASE WHEN p_share_email THEN person.email ELSE '' END, p_purpose, p_message, CASE WHEN p_purpose = 'visit' THEN p_on END);
      outcome := 'sent';
    END IF;
  END IF;
  PERFORM public.inquiry_close();
  RETURN outcome;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.inquiry_church_list(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  IF public.inquiry_church_actor(p_tenant) IS NOT NULL THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.sender_name, 'email', nullif(i.sender_email, ''), 'purpose', i.purpose,
      'visitOn', i.starts_on, 'message', i.message, 'status', i.status, 'reply', i.reply, 'createdAt', i.created_at) ORDER BY i.created_at DESC, i.id), '[]')
    INTO result FROM (SELECT * FROM public.inquiries WHERE church_id = p_tenant AND status <> 'withdrawn' ORDER BY created_at DESC, id LIMIT 100) i;
  END IF;
  PERFORM public.inquiry_close();
  RETURN result;
END $$;
--> statement-breakpoint
-- The menu's number: the open requests only, for the same owner or admin. No name, address or words leave the database.
CREATE FUNCTION public.inquiry_church_open_count(p_tenant uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result integer;
BEGIN
  IF public.inquiry_church_actor(p_tenant) IS NOT NULL THEN
    SELECT count(*)::integer INTO result FROM public.inquiries WHERE church_id = p_tenant AND status = 'sent';
  END IF;
  PERFORM public.inquiry_close();
  RETURN result;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.inquiry_church_answer(p_tenant uuid, p_id uuid, p_status text, p_reply text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE changed integer := 0;
BEGIN
  IF p_status IN ('accepted', 'declined') AND public.inquiry_church_actor(p_tenant) IS NOT NULL THEN
    UPDATE public.inquiries SET status = p_status, reply = coalesce(p_reply, ''), answered_at = now() WHERE id = p_id AND church_id = p_tenant AND status = 'sent';
    GET DIAGNOSTICS changed = ROW_COUNT;
  END IF;
  PERFORM public.inquiry_close();
  RETURN changed > 0;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.inquiry_church_block(p_tenant uuid, p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE person text; done boolean := false;
BEGIN
  IF public.inquiry_church_actor(p_tenant) IS NOT NULL THEN
    SELECT i.sender_id INTO person FROM public.inquiries i WHERE i.id = p_id AND i.church_id = p_tenant;
    IF person IS NOT NULL THEN
      INSERT INTO public.inquiry_blocks (blocker_tenant_id, blocked_user_id) VALUES (p_tenant, person) ON CONFLICT DO NOTHING;
      UPDATE public.inquiries SET status = 'declined', answered_at = now() WHERE church_id = p_tenant AND sender_id = person AND status = 'sent';
      done := true;
    END IF;
  END IF;
  PERFORM public.inquiry_close();
  RETURN done;
END $$;
--> statement-breakpoint
-- The person's own side: invitations that reached their minister profile (from churches they have not blocked), and what they sent to churches.
CREATE FUNCTION public.inquiry_mine() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.user_id', coalesce(actor, ''), true);
  PERFORM set_config('app.inquiries', 'on', true);
  SELECT jsonb_build_object(
    'received', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'name', i.sender_name, 'role', i.role, 'message', i.message,
        'startsOn', i.starts_on, 'endsOn', i.ends_on, 'online', i.online, 'place', i.place, 'status', i.status, 'reply', i.reply,
        'reported', i.reported_at IS NOT NULL, 'createdAt', i.created_at) ORDER BY i.created_at DESC, i.id)
      FROM (SELECT x.* FROM public.inquiries x JOIN public.minister_profiles m ON m.id = x.minister_id
        WHERE m.user_id = actor AND x.status <> 'withdrawn'
          AND NOT EXISTS (SELECT FROM public.inquiry_blocks b WHERE b.blocker_user_id = actor AND b.blocked_tenant_id = x.sender_tenant_id)
        ORDER BY x.created_at DESC, x.id LIMIT 100) i), '[]'),
    'sent', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'ministryId', i.church_id, 'purpose', i.purpose, 'visitOn', i.starts_on, 'message', i.message,
        'status', i.status, 'reply', i.reply, 'createdAt', i.created_at) ORDER BY i.created_at DESC, i.id)
      FROM (SELECT * FROM public.inquiries WHERE sender_id = actor AND church_id IS NOT NULL AND status <> 'withdrawn' ORDER BY created_at DESC, id LIMIT 100) i), '[]'))
  INTO result WHERE actor IS NOT NULL;
  PERFORM public.inquiry_close();
  RETURN result;
END $$;
--> statement-breakpoint
-- The minister answers: accept or decline with an optional reply, block the church, or report the message. Accepting creates nothing else.
CREATE FUNCTION public.inquiry_mine_act(p_id uuid, p_action text, p_reply text, p_reason text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); found_row record; done boolean := false;
BEGIN
  IF actor IS NULL OR NOT public.account_lock_present(actor) THEN RETURN false; END IF;
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.inquiries', 'on', true);
  SELECT i.id, i.status, i.sender_tenant_id INTO found_row FROM public.inquiries i JOIN public.minister_profiles m ON m.id = i.minister_id
    WHERE i.id = p_id AND m.user_id = actor AND i.status <> 'withdrawn' FOR UPDATE OF i;
  IF found_row.id IS NOT NULL THEN
    IF p_action IN ('accept', 'decline') AND found_row.status = 'sent' THEN
      UPDATE public.inquiries SET status = CASE p_action WHEN 'accept' THEN 'accepted' ELSE 'declined' END, reply = coalesce(p_reply, ''), answered_at = now() WHERE id = p_id;
      done := true;
    ELSIF p_action = 'block' THEN
      INSERT INTO public.inquiry_blocks (blocker_user_id, blocked_tenant_id) VALUES (actor, found_row.sender_tenant_id) ON CONFLICT DO NOTHING;
      UPDATE public.inquiries i SET status = 'declined', answered_at = now() FROM public.minister_profiles m
        WHERE m.id = i.minister_id AND m.user_id = actor AND i.sender_tenant_id = found_row.sender_tenant_id AND i.status = 'sent';
      done := true;
    ELSIF p_action = 'report' AND p_reason IS NOT NULL THEN
      UPDATE public.inquiries SET report_reason = p_reason, reported_at = coalesce(reported_at, now()) WHERE id = p_id;
      done := true;
    END IF;
  END IF;
  PERFORM public.inquiry_close();
  RETURN done;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_inquiry_reports(p_after_at timestamptz, p_after uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); result jsonb;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF public.platform_staff_role(actor) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.inquiries', 'on', true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'ministryId', i.sender_tenant_id, 'name', i.sender_name, 'reason', i.report_reason,
    'message', i.message, 'reportedAt', i.reported_at) ORDER BY i.reported_at, i.id), '[]')
  INTO result FROM (SELECT * FROM public.inquiries WHERE reported_at IS NOT NULL AND report_resolved_at IS NULL
    AND (p_after IS NULL OR (reported_at, id) > (p_after_at, p_after)) ORDER BY reported_at, id LIMIT 101) i;
  PERFORM public.inquiry_close();
  PERFORM public.platform_staff_log(actor, 'minister_directory.reports', 'queue', 'inquiries', NULL);
  RETURN result;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.platform_inquiry_resolve(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); changed integer;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  IF public.platform_staff_role(actor) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'not staff' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('app.inquiries', 'on', true);
  UPDATE public.inquiries SET report_resolved_at = now() WHERE id = p_id AND reported_at IS NOT NULL AND report_resolved_at IS NULL;
  GET DIAGNOSTICS changed = ROW_COUNT;
  PERFORM public.inquiry_close();
  IF changed = 0 THEN RETURN false; END IF;
  PERFORM public.platform_staff_log(actor, 'minister_directory.reports', 'inquiry', p_id::text, NULL);
  RETURN true;
END $$;
--> statement-breakpoint
-- The person takes back what they asked a church: the words and the address go at once. The row stays, empty, so it still counts for the daily limit.
CREATE FUNCTION public.inquiry_mine_withdraw(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); changed integer;
BEGIN
  IF actor IS NULL OR NOT public.account_lock_present(actor) THEN RETURN false; END IF;
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.inquiries', 'on', true);
  UPDATE public.inquiries SET status = 'withdrawn', message = '', sender_email = '', reply = '', answered_at = now()
    WHERE id = p_id AND sender_id = actor AND church_id IS NOT NULL AND status <> 'withdrawn';
  GET DIAGNOSTICS changed = ROW_COUNT;
  PERFORM public.inquiry_close();
  RETURN changed > 0;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.inquiry_export(), public.inquiry_invite(uuid, uuid, jsonb), public.inquiry_invitations(uuid), public.inquiry_withdraw(uuid, uuid),
  public.inquiry_church_send(uuid, text, text, boolean, date), public.inquiry_church_list(uuid), public.inquiry_church_open_count(uuid), public.inquiry_church_answer(uuid, uuid, text, text),
  public.inquiry_church_block(uuid, uuid), public.inquiry_mine(), public.inquiry_mine_act(uuid, text, text, text), public.inquiry_mine_withdraw(uuid),
  public.platform_inquiry_reports(timestamptz, uuid), public.platform_inquiry_resolve(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.inquiry_invite(uuid, uuid, jsonb), public.inquiry_invitations(uuid), public.inquiry_withdraw(uuid, uuid),
  public.inquiry_church_send(uuid, text, text, boolean, date), public.inquiry_church_list(uuid), public.inquiry_church_open_count(uuid), public.inquiry_church_answer(uuid, uuid, text, text),
  public.inquiry_church_block(uuid, uuid), public.inquiry_mine(), public.inquiry_mine_act(uuid, text, text, text), public.inquiry_mine_withdraw(uuid),
  public.platform_inquiry_reports(timestamptz, uuid), public.platform_inquiry_resolve(uuid) TO harvest_app;
--> statement-breakpoint
-- Removed by the existing retention worker: 180 days after an answer, a year after a message nobody answered.
DO $$
DECLARE
  prior text := current_setting('app.retention_jobs', true);
  definition text := pg_get_functiondef('public.retention_rule_batch(text,integer)'::regprocedure);
  anchor constant text := $anchor$WHEN 'retention_run_logs' THEN$anchor$;
  addition constant text := $sql$WHEN 'inquiries' THEN
    WITH candidates AS (
      SELECT id FROM public.inquiries WHERE answered_at <= now() - interval '180 days' OR (answered_at IS NULL AND created_at <= now() - interval '365 days')
      ORDER BY created_at, id LIMIT p_limit FOR UPDATE SKIP LOCKED
    )
    DELETE FROM public.inquiries i USING candidates c WHERE i.id = c.id;
    GET DIAGNOSTICS deleted = ROW_COUNT;
  $sql$;
BEGIN
  IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN
    RAISE EXCEPTION 'inquiries: expected one retention rule anchor';
  END IF;
  EXECUTE replace(definition, anchor, addition || anchor);
  PERFORM set_config('app.retention_jobs', 'on', true);
  INSERT INTO public.retention_rule_status(rule, interval_hours) VALUES ('inquiries', 24);
  PERFORM set_config('app.retention_jobs', coalesce(prior, ''), true);
END $$;
--> statement-breakpoint
-- A write that overlapped an account deletion is not kept (the guard of 0282).
SELECT public.account_guard_table('public.inquiries', 'sender_id');--> statement-breakpoint
SELECT public.account_guard_table('public.inquiry_blocks', 'blocker_user_id');--> statement-breakpoint
SELECT public.account_guard_table('public.inquiry_blocks', 'blocked_user_id');
