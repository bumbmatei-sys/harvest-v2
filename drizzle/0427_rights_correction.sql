CREATE TABLE "crm_correction_notes" (
	"tenant_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"person_name" text NOT NULL,
	"person_email" text NOT NULL,
	"wrong" text NOT NULL,
	"should_be" text NOT NULL,
	"client_key" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crm_correction_notes_tenant_id_request_id_pk" PRIMARY KEY("tenant_id","request_id"),
	CONSTRAINT "crm_correction_notes_words" CHECK (length("crm_correction_notes"."wrong") between 1 and 1000 and length("crm_correction_notes"."should_be") between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "crm_correction_notes" ADD CONSTRAINT "crm_correction_notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_correction_notes" ADD CONSTRAINT "crm_correction_notes_request_fk" FOREIGN KEY ("tenant_id","request_id") REFERENCES "public"."crm_rights_requests"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "crm_correction_notes_once" ON "crm_correction_notes" USING btree ("user_id","client_key");
--> statement-breakpoint
-- U10-07: a person asks a ministry to correct what it holds about them. The register keeps codes and dates only (policy pack §7), so what they wrote is
-- kept beside it, only while the request is open. The application role never writes here: the two functions below do, as the migration owner.
ALTER TABLE public.crm_correction_notes ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.crm_correction_notes FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.crm_correction_notes FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT ON public.crm_correction_notes TO harvest_app;--> statement-breakpoint
-- The same people who may read the register.
CREATE POLICY crm_correction_notes_staff ON public.crm_correction_notes FOR SELECT TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = crm_correction_notes.tenant_id
      AND m.user_id = nullif(current_setting('app.user_id', true), '') AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')));--> statement-breakpoint
DO $$ DECLARE inside text := $p$coalesce(current_setting('app.correction_note', true), '') = 'on'$p$;
  actor text := $p$nullif(current_setting('app.user_id', true), '')$p$;
BEGIN
  EXECUTE pg_catalog.format('CREATE POLICY crm_correction_notes_owner ON public.crm_correction_notes TO %I USING (%s) WITH CHECK (%s)', current_user, inside, inside);
  EXECUTE pg_catalog.format($p$CREATE POLICY export_personal_entry ON public.crm_correction_notes FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND user_id = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
  EXECUTE pg_catalog.format($p$CREATE POLICY account_erase_user_id ON public.crm_correction_notes TO %I
    USING (user_id = nullif(current_setting('app.user_id', true), '') AND public.account_erase_active())
    WITH CHECK (public.account_erase_active())$p$, current_user);
  -- What the two functions read and write elsewhere, and only while they run: the person's own memberships, and one new register row.
  EXECUTE pg_catalog.format('CREATE POLICY correction_member ON public.workspace_members FOR SELECT TO %I USING (%s AND user_id = %s)', current_user, inside, actor);
  EXECUTE pg_catalog.format('CREATE POLICY correction_community_member ON public.community_memberships FOR SELECT TO %I USING (%s AND user_id = %s)', current_user, inside, actor);
  EXECUTE pg_catalog.format('CREATE POLICY correction_ministry ON public.workspaces FOR SELECT TO %I USING (%s)', current_user, inside);
  EXECUTE pg_catalog.format('CREATE POLICY correction_register_read ON public.crm_rights_requests FOR SELECT TO %I USING (%s)', current_user, inside);
  EXECUTE pg_catalog.format($p$CREATE POLICY correction_register_add ON public.crm_rights_requests FOR INSERT TO %I WITH CHECK (%s AND handler_id IS NULL AND kind = 'correction')$p$, current_user, inside);
  EXECUTE pg_catalog.format($p$CREATE POLICY correction_register_audit ON public.audit_logs FOR INSERT TO %I WITH CHECK (%s AND actor_id = %s AND action = 'privacy.rights_create')$p$, current_user, inside, actor);
END $$;--> statement-breakpoint
SELECT public.account_guard_table('public.crm_correction_notes', 'user_id');--> statement-breakpoint
-- A request the person sent has no handler yet: the audit names them as who did it.
DO $$ DECLARE definition text := pg_catalog.pg_get_functiondef('public.crm_audit_rights_change()'::regprocedure); anchor text := 'NEW.handler_id, CASE TG_OP';
BEGIN
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'correction requests: unexpected audit body';
  END IF;
  EXECUTE pg_catalog.replace(definition, anchor, $n$coalesce(NEW.handler_id, CASE WHEN current_setting('app.correction_note', true) = 'on' THEN nullif(current_setting('app.user_id', true), '') END), CASE TG_OP$n$);
END $$;--> statement-breakpoint
-- The ministries a person belongs to (on its team, or an active member of one of its communities), open ones only.
CREATE FUNCTION public.rights_correction_ministries() RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); previous text := coalesce(current_setting('app.correction_note', true), ''); found jsonb;
BEGIN
  IF actor IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM set_config('app.correction_note', 'on', true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('tenantId', w.tenant_id, 'name', w.name) ORDER BY w.name, w.tenant_id), '[]'::jsonb) INTO found
    FROM public.workspaces w
    WHERE (EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = w.tenant_id AND m.user_id = actor)
        OR EXISTS (SELECT FROM public.community_memberships c WHERE c.tenant_id = w.tenant_id AND c.user_id = actor AND c.status = 'active'))
      AND NOT public.ministry_closing(w.tenant_id);
  PERFORM set_config('app.correction_note', previous, true);
  RETURN found;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.rights_correction_ministries() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.rights_correction_ministries() TO harvest_app;--> statement-breakpoint
-- One request from the signed-in person to one of those ministries. Sent again (the same key, or the same words while still open), it is the same one.
-- Returns 'sent', 'not_found' (not theirs to send to), 'invalid' or 'too_many' (five open ones in one ministry).
CREATE FUNCTION public.rights_correction_send(p_tenant uuid, p_wrong text, p_should text, p_key uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); previous text := coalesce(current_setting('app.correction_note', true), '');
  wrong_words text := btrim(coalesce(p_wrong, '')); right_words text := btrim(coalesce(p_should, '')); added uuid; answer text := 'sent';
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR p_key IS NULL THEN RETURN 'not_found'; END IF;
  IF pg_catalog.length(wrong_words) NOT BETWEEN 1 AND 1000 OR pg_catalog.length(right_words) NOT BETWEEN 1 AND 1000 THEN RETURN 'invalid'; END IF;
  IF NOT EXISTS (SELECT FROM pg_catalog.jsonb_array_elements(public.rights_correction_ministries()) x WHERE (x.value->>'tenantId')::uuid = p_tenant) THEN RETURN 'not_found'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('rights-correction:' || actor, 0));
  PERFORM set_config('app.correction_note', 'on', true);
  IF NOT EXISTS (SELECT FROM public.crm_correction_notes n WHERE n.user_id = actor
      AND (n.client_key = p_key OR (n.tenant_id = p_tenant AND n.wrong = wrong_words AND n.should_be = right_words))) THEN
    IF (SELECT count(*) FROM public.crm_correction_notes n WHERE n.user_id = actor AND n.tenant_id = p_tenant) >= 5 THEN
      answer := 'too_many';
    ELSE
      INSERT INTO public.crm_rights_requests (tenant_id, handler_id, kind, verification, deadline)
        VALUES (p_tenant, NULL, 'correction', 'pending', pg_catalog.now()) RETURNING id INTO added;
      INSERT INTO public.crm_correction_notes (tenant_id, request_id, user_id, person_name, person_email, wrong, should_be, client_key)
        SELECT p_tenant, added, u.id, u.name, u.email, wrong_words, right_words, p_key FROM public.users u WHERE u.id = actor;
    END IF;
  END IF;
  PERFORM set_config('app.correction_note', previous, true);
  RETURN answer;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.rights_correction_send(uuid, text, text, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.rights_correction_send(uuid, text, text, uuid) TO harvest_app;--> statement-breakpoint
-- Closing the request removes what the person wrote.
CREATE FUNCTION public.crm_correction_notes_close() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.correction_note', true), '');
BEGIN
  PERFORM set_config('app.correction_note', 'on', true);
  DELETE FROM public.crm_correction_notes WHERE tenant_id = NEW.tenant_id AND request_id = NEW.id;
  PERFORM set_config('app.correction_note', previous, true);
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.crm_correction_notes_close() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER crm_correction_notes_close AFTER UPDATE ON public.crm_rights_requests
  FOR EACH ROW WHEN (NEW.outcome IS NOT NULL AND OLD.outcome IS NULL) EXECUTE FUNCTION public.crm_correction_notes_close();--> statement-breakpoint
-- The words are the person's: in their download while open, and gone with their account.
DO $$ DECLARE definition text; patched text;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, $a$SELECT 'personalPins',$a$, $s$SELECT 'correctionRequests', coalesce(jsonb_agg(to_jsonb(n) - 'user_id' - 'client_key' - 'tenant_id' - 'request_id'), '[]') FROM public.crm_correction_notes n WHERE n.user_id = actor
    UNION ALL SELECT 'personalPins',$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing correction request export anchor'; END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $s$DELETE FROM public.crm_correction_notes WHERE user_id = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing correction request deletion anchor'; END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
-- The functions' flag is cleared by every scope reset, like the other definer flags.
DO $$ DECLARE definition text; anchor text := quote_literal('app.access_target') || ','; BEGIN
  FOREACH definition IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_catalog.pg_get_functiondef(definition::regprocedure);
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
      RAISE EXCEPTION 'correction requests: unexpected scope reset body';
    END IF;
    EXECUTE pg_catalog.replace(definition, anchor, anchor || quote_literal('app.correction_note') || ',');
  END LOOP;
END $$;
