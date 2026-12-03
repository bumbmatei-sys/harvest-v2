CREATE TABLE "crm_contact_restrictions" (
	"tenant_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"restricted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crm_contact_restrictions_tenant_id_contact_id_pk" PRIMARY KEY("tenant_id","contact_id")
);
--> statement-breakpoint
ALTER TABLE "crm_rights_requests" ADD COLUMN "contact_id" uuid;--> statement-breakpoint
ALTER TABLE "crm_rights_requests" ADD COLUMN "extension_reason" text;--> statement-breakpoint
ALTER TABLE "crm_rights_requests" ADD COLUMN "extended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "crm_rights_requests" ADD COLUMN "refusal_reason" text;--> statement-breakpoint
ALTER TABLE "crm_contact_restrictions" ADD CONSTRAINT "crm_contact_restrictions_contact_fk" FOREIGN KEY ("tenant_id","contact_id") REFERENCES "public"."contacts"("tenant_id","id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "crm_rights_requests_contact" ON "crm_rights_requests" USING btree ("tenant_id","contact_id") WHERE "crm_rights_requests"."contact_id" is not null;--> statement-breakpoint
-- Rights register, policy pack §7 steps 1-7 (founder-approved 27 Nov 2026 as engineering-drafted policy, not legal advice).
-- Codes and dates only: the register never holds request text or identity documents.
-- The person link follows contact erasure's re-key to the tombstone (ON UPDATE CASCADE). Import rollback keeps a person a request names
-- (hook below); the ON DELETE SET NULL is only a fallback. A merge moves the link to the surviving person (hook below). The audit trigger records only whether a person is linked, never the id.
ALTER TABLE public.crm_rights_requests ADD CONSTRAINT crm_rights_requests_contact_fk FOREIGN KEY (tenant_id, contact_id)
  REFERENCES public.contacts(tenant_id, id) ON DELETE SET NULL (contact_id) ON UPDATE CASCADE;
ALTER TABLE public.crm_rights_requests DROP CONSTRAINT crm_rights_requests_kind_check;
ALTER TABLE public.crm_rights_requests ADD CONSTRAINT crm_rights_requests_kind_check
  CHECK (kind IN ('access', 'erasure', 'correction', 'restriction', 'objection', 'portability'));
-- Art. 12(3): one extension, with a reason code, recorded before the original one-month deadline; never past receipt + 3 months.
-- Month arithmetic is in UTC so the bound does not depend on the session time zone.
ALTER TABLE public.crm_rights_requests ADD CONSTRAINT crm_rights_extension_reason
  CHECK (extension_reason IN ('complexity', 'number_of_requests'));
ALTER TABLE public.crm_rights_requests ADD CONSTRAINT crm_rights_extension_pair
  CHECK ((extension_reason IS NULL) = (extended_at IS NULL));
ALTER TABLE public.crm_rights_requests ADD CONSTRAINT crm_rights_extension_in_time
  CHECK (extended_at IS NULL OR extended_at < ((received_at AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC');
-- Art. 12(4): a refusal carries a reason code; nothing else does.
ALTER TABLE public.crm_rights_requests ADD CONSTRAINT crm_rights_refusal_reason
  CHECK (refusal_reason IN ('manifestly_unfounded', 'excessive', 'identity_not_verified', 'legal_exemption'));
-- Rows written before this migration could hold a free deadline or a refusal without a code. These two are added NOT VALID and
-- validated only when no such row exists, so a replay on a database with old synthetic rows still succeeds. New writes are always checked.
ALTER TABLE public.crm_rights_requests ADD CONSTRAINT crm_rights_deadline_window
  CHECK (deadline <= ((received_at AT TIME ZONE 'UTC') + interval '3 months') AT TIME ZONE 'UTC') NOT VALID;
ALTER TABLE public.crm_rights_requests ADD CONSTRAINT crm_rights_refusal_pair
  CHECK ((outcome IS NOT DISTINCT FROM 'refused') = (refusal_reason IS NOT NULL)) NOT VALID;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM public.crm_rights_requests WHERE deadline > ((received_at AT TIME ZONE 'UTC') + interval '3 months') AT TIME ZONE 'UTC') THEN
    ALTER TABLE public.crm_rights_requests VALIDATE CONSTRAINT crm_rights_deadline_window;
  END IF;
  IF NOT EXISTS (SELECT FROM public.crm_rights_requests WHERE (outcome IS NOT DISTINCT FROM 'refused') <> (refusal_reason IS NOT NULL)) THEN
    ALTER TABLE public.crm_rights_requests VALIDATE CONSTRAINT crm_rights_refusal_pair;
  END IF;
END $$;
--> statement-breakpoint
-- The deadline is set by the database: one calendar month (UTC) from receipt. It moves only through the one extension. Receipt and type
-- are fixed once recorded.
CREATE FUNCTION public.crm_rights_deadline_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE base timestamptz := ((NEW.received_at AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC';
DECLARE cap timestamptz := ((NEW.received_at AT TIME ZONE 'UTC') + interval '3 months') AT TIME ZONE 'UTC';
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.received_at > pg_catalog.statement_timestamp() OR NEW.extension_reason IS NOT NULL OR NEW.extended_at IS NOT NULL THEN
      RAISE EXCEPTION 'rights request deadline' USING ERRCODE = 'check_violation';
    END IF;
    NEW.deadline := base;
    RETURN NEW;
  END IF;
  IF NEW.received_at IS DISTINCT FROM OLD.received_at OR NEW.kind IS DISTINCT FROM OLD.kind THEN
    RAISE EXCEPTION 'rights request receipt' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.deadline IS DISTINCT FROM OLD.deadline OR NEW.extension_reason IS DISTINCT FROM OLD.extension_reason THEN
    IF OLD.extension_reason IS NOT NULL OR NEW.extension_reason IS NULL OR OLD.outcome IS NOT NULL OR NEW.outcome IS NOT NULL
      OR pg_catalog.statement_timestamp() >= base OR NEW.deadline <= OLD.deadline OR NEW.deadline > cap THEN
      RAISE EXCEPTION 'rights request extension' USING ERRCODE = 'check_violation';
    END IF;
    NEW.extended_at := pg_catalog.statement_timestamp();
  ELSIF NEW.extended_at IS DISTINCT FROM OLD.extended_at THEN
    RAISE EXCEPTION 'rights request extension' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.crm_rights_deadline_guard() FROM PUBLIC;
CREATE TRIGGER crm_rights_deadline_guard BEFORE INSERT OR UPDATE ON public.crm_rights_requests
  FOR EACH ROW EXECUTE FUNCTION public.crm_rights_deadline_guard();
--> statement-breakpoint
-- Audit: add the new codes (never text, never the person's id), and skip system re-links of the person (erasure re-key, import rollback,
-- merge), which run as the table owner and change nothing a handler did. Patched in place with an exact-one-occurrence assertion per anchor.
DO $$
DECLARE def text; patched text; step record;
BEGIN
  def := pg_catalog.pg_get_functiondef('public.crm_audit_rights_change()'::regprocedure);
  FOR step IN SELECT * FROM (VALUES
    ($o$IF TG_OP = 'UPDATE' AND NEW.handler_id IS NULL
    AND (pg_catalog.to_jsonb(NEW) - 'handler_id') = (pg_catalog.to_jsonb(OLD) - 'handler_id') THEN RETURN NEW; END IF;$o$,
     $n$IF TG_OP = 'UPDATE' AND current_user <> 'harvest_app' AND (NEW.handler_id IS NULL OR NEW.handler_id = OLD.handler_id)
    AND (pg_catalog.to_jsonb(NEW) - 'handler_id' - 'contact_id') = (pg_catalog.to_jsonb(OLD) - 'handler_id' - 'contact_id') THEN RETURN NEW; END IF;$n$),
    ($o$'outcome', coalesce(NEW.outcome, 'open')));$o$,
     $n$'outcome', coalesce(NEW.outcome, 'open'),
        'contact', CASE WHEN NEW.contact_id IS NULL THEN 'none' ELSE 'linked' END,
        'extension', coalesce(NEW.extension_reason, 'none'), 'refusal', coalesce(NEW.refusal_reason, 'none')));$n$)
  ) AS s(old_text, new_text) LOOP
    patched := pg_catalog.replace(def, step.old_text, step.new_text);
    IF pg_catalog.strpos(def, step.old_text) = 0
      OR pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(step.new_text) - pg_catalog.length(step.old_text) THEN
      RAISE EXCEPTION 'crm_audit_rights_change: expected exactly one anchor';
    END IF;
    def := patched;
  END LOOP;
  EXECUTE def;
END $$;
--> statement-breakpoint
-- Art. 18 restriction. A row means the person is restricted; mayContact refuses every purpose and channel while it exists.
-- Every ministry member may read it, so any caller who can see the person also sees the restriction (fail closed at send time).
-- Only an owner or admin may set or lift it (the stored role: 'owner_admin' is never granted to a collaborator), through the audited API (contact.restrict / contact.unrestrict; the actor is in the audit row,
-- so no user id is stored here).
ALTER TABLE public.crm_contact_restrictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_contact_restrictions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_contact_restrictions FROM PUBLIC, harvest_app;
GRANT SELECT, INSERT, DELETE ON public.crm_contact_restrictions TO harvest_app;
CREATE POLICY crm_contact_restrictions_read ON public.crm_contact_restrictions FOR SELECT TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = crm_contact_restrictions.tenant_id
      AND m.user_id = nullif(current_setting('app.user_id', true), '')));
CREATE POLICY crm_contact_restrictions_set ON public.crm_contact_restrictions FOR INSERT TO harvest_app
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = crm_contact_restrictions.tenant_id
      AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')));
CREATE POLICY crm_contact_restrictions_lift ON public.crm_contact_restrictions FOR DELETE TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = crm_contact_restrictions.tenant_id
      AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')));
-- The restriction date is the database's own clock; only the merge hook below may carry an earlier date to the survivor.
CREATE FUNCTION public.crm_restriction_stamp() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user = 'harvest_app' OR coalesce(pg_catalog.current_setting('app.crm_rights_merge', true), '') IS DISTINCT FROM NEW.tenant_id::text THEN
    NEW.restricted_at := pg_catalog.now();
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.crm_restriction_stamp() FROM PUBLIC;
CREATE TRIGGER crm_restriction_stamp BEFORE INSERT OR UPDATE ON public.crm_contact_restrictions
  FOR EACH ROW EXECUTE FUNCTION public.crm_restriction_stamp();
--> statement-breakpoint
-- Merge: the surviving person inherits a restriction (either restricted means restricted) and the rights-request link, before the source
-- is erased. Runs inside merge_contacts as the owner; app.crm_rights_merge names the tenant only for these two statements.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY crm_rights_merge ON public.crm_contact_restrictions TO %I
    USING (tenant_id::text = current_setting('app.crm_rights_merge', true))
    WITH CHECK (tenant_id::text = current_setting('app.crm_rights_merge', true))$p$, current_user);
  EXECUTE format($p$CREATE POLICY crm_rights_merge_read ON public.crm_rights_requests FOR SELECT TO %I
    USING (tenant_id::text = current_setting('app.crm_rights_merge', true))$p$, current_user);
  EXECUTE format($p$CREATE POLICY crm_rights_merge_relink ON public.crm_rights_requests FOR UPDATE TO %I
    USING (tenant_id::text = current_setting('app.crm_rights_merge', true))
    WITH CHECK (tenant_id::text = current_setting('app.crm_rights_merge', true))$p$, current_user);
END $$;
CREATE FUNCTION public.crm_rights_move_contact(p_tenant uuid, p_target uuid, p_source uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM pg_catalog.set_config('app.crm_rights_merge', p_tenant::text, true);
  INSERT INTO public.crm_contact_restrictions (tenant_id, contact_id, restricted_at)
    SELECT tenant_id, p_target, restricted_at FROM public.crm_contact_restrictions WHERE tenant_id = p_tenant AND contact_id = p_source
    ON CONFLICT (tenant_id, contact_id) DO UPDATE SET restricted_at = least(public.crm_contact_restrictions.restricted_at, excluded.restricted_at);
  UPDATE public.crm_rights_requests SET contact_id = p_target WHERE tenant_id = p_tenant AND contact_id = p_source;
  PERFORM pg_catalog.set_config('app.crm_rights_merge', '', true);
END $$;
REVOKE ALL ON FUNCTION public.crm_rights_move_contact(uuid, uuid, uuid) FROM PUBLIC, harvest_app;
DO $$
DECLARE def text; updated text;
  needle constant text := 'PERFORM public.erase_contact(p_tenant, p_source);';
  added constant text := 'PERFORM public.crm_rights_move_contact(p_tenant, p_target, p_source); ';
BEGIN
  def := pg_catalog.pg_get_functiondef('public.merge_contacts_before_nl02(uuid,uuid,uuid)'::regprocedure);
  updated := pg_catalog.replace(def, needle, added || needle);
  IF pg_catalog.length(updated) - pg_catalog.length(def) <> pg_catalog.length(added) THEN
    RAISE EXCEPTION 'merge_contacts_before_nl02: expected one contact merge erasure hook';
  END IF;
  EXECUTE updated;
END $$;
-- The reset helpers blank the new flags, like every other owner-policy flag.
DO $$
DECLARE target text; def text; patched text;
  old_entry text := '''app.rights_retention'',';
  new_entry text := '''app.crm_rights_merge'',''app.crm_restriction_read'',''app.rights_retention'',';
BEGIN
  FOREACH target IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()'] LOOP
    def := pg_catalog.pg_get_functiondef(target::regprocedure);
    patched := pg_catalog.replace(def, old_entry, new_entry);
    IF pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(new_entry) - pg_catalog.length(old_entry) THEN
      RAISE EXCEPTION '%: expected exactly one rights retention entry', target;
    END IF;
    EXECUTE patched;
  END LOOP;
END $$;
--> statement-breakpoint
-- The restriction stops outreach in the SQL send paths too, not only in mayContact.
-- crm_contact_restricted is an invoker helper. Called by the app (the newsletter subscription trigger) it reads through the member policy
-- above; called inside an owner definer (newsletter send and automation workers, Auto-DM, follow-up) it names the tenant in
-- app.crm_restriction_read for its one read, then restores the previous value.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY crm_restriction_check ON public.crm_contact_restrictions FOR SELECT TO %I
    USING (tenant_id::text = current_setting('app.crm_restriction_read', true))$p$, current_user);
END $$;
CREATE FUNCTION public.crm_contact_restricted(p_tenant uuid, p_contact uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := pg_catalog.current_setting('app.crm_restriction_read', true); restricted boolean;
BEGIN
  PERFORM pg_catalog.set_config('app.crm_restriction_read', coalesce(p_tenant::text, ''), true);
  restricted := EXISTS (SELECT 1 FROM public.crm_contact_restrictions r WHERE r.tenant_id = p_tenant AND r.contact_id = p_contact);
  PERFORM pg_catalog.set_config('app.crm_restriction_read', coalesce(prior, ''), true);
  RETURN restricted;
END $$;
REVOKE ALL ON FUNCTION public.crm_contact_restricted(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.crm_contact_restricted(uuid, uuid) TO harvest_app;
-- Patched in place (current definitions, which later migrations may have changed), one exact anchor each:
-- newsletter_consent_allowed covers campaign and automation sends, the subscription guard, nl02 grants and eligibility counts;
-- social_auto_dm_consent and social_auto_dm_begin cover Auto-DM; followup_consent_effective covers opening, assigning and attempting follow-up cases.
DO $$
DECLARE def text; patched text; step record;
BEGIN
  FOR step IN SELECT * FROM (VALUES
    ('public.newsletter_consent_allowed(uuid,uuid,uuid)',
     $o$ SELECT EXISTS(SELECT 1 FROM public.contacts WHERE tenant_id=p_tenant AND id=p_contact AND erased_at IS NULL)$o$,
     $n$ SELECT EXISTS(SELECT 1 FROM public.contacts WHERE tenant_id=p_tenant AND id=p_contact AND erased_at IS NULL)
 AND NOT public.crm_contact_restricted(p_tenant, p_contact)$n$),
    ('public.social_auto_dm_consent(uuid,uuid,text)',
     $o$  SELECT NOT EXISTS ($o$,
     $n$  SELECT NOT public.crm_contact_restricted(p_tenant, p_contact) AND NOT EXISTS ($n$),
    ('public.followup_consent_effective(uuid,uuid)',
     $o$WHERE r.tenant_id = p_tenant AND r.id = p_response AND r.status = 'associated' AND r.contact_id IS NOT NULL$o$,
     $n$WHERE r.tenant_id = p_tenant AND r.id = p_response AND r.status = 'associated' AND r.contact_id IS NOT NULL
      AND NOT public.crm_contact_restricted(r.tenant_id, r.contact_id)$n$),
    -- A service-only Auto-DM skips the consent function, so the linked person's restriction is also checked where the person is locked.
    ('public.social_auto_dm_begin(uuid,uuid,uuid,text,text,timestamp with time zone,integer,text,text)',
     $o$    IF NOT FOUND THEN RETURN 'suppressed'; END IF;
    IF purpose='service' AND EXISTS ($o$,
     $n$    IF NOT FOUND THEN RETURN 'suppressed'; END IF;
    IF public.crm_contact_restricted(p_tenant, person) THEN RETURN 'suppressed'; END IF;
    IF purpose='service' AND EXISTS ($n$)
  ) AS s(target, old_text, new_text) LOOP
    def := pg_catalog.pg_get_functiondef(step.target::regprocedure);
    patched := pg_catalog.replace(def, step.old_text, step.new_text);
    IF pg_catalog.strpos(def, step.old_text) = 0
      OR pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(step.new_text) - pg_catalog.length(step.old_text) THEN
      RAISE EXCEPTION '%: expected exactly one restriction anchor', step.target;
    END IF;
    EXECUTE patched;
  END LOOP;
END $$;
-- Import rollback deletes an unchanged person that an import created, and reverts the fields an import filled on an existing person. A
-- restriction or a linked rights request does not bump the person's version, so the rollback now leaves such a person untouched in both
-- cases (counted as kept, like a person changed since the import). The owner reads both tables
-- through the same tenant flag as the restriction check.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY crm_rights_hold_read ON public.crm_rights_requests FOR SELECT TO %I
    USING (tenant_id::text = current_setting('app.crm_restriction_read', true))$p$, current_user);
END $$;
CREATE FUNCTION public.crm_contact_rights_hold(p_tenant uuid, p_contact uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := pg_catalog.current_setting('app.crm_restriction_read', true); held boolean;
BEGIN
  PERFORM pg_catalog.set_config('app.crm_restriction_read', coalesce(p_tenant::text, ''), true);
  held := EXISTS (SELECT 1 FROM public.crm_contact_restrictions r WHERE r.tenant_id = p_tenant AND r.contact_id = p_contact)
    OR EXISTS (SELECT 1 FROM public.crm_rights_requests q WHERE q.tenant_id = p_tenant AND q.contact_id = p_contact);
  PERFORM pg_catalog.set_config('app.crm_restriction_read', coalesce(prior, ''), true);
  RETURN held;
END $$;
REVOKE ALL ON FUNCTION public.crm_contact_rights_hold(uuid, uuid) FROM PUBLIC, harvest_app;
DO $$
DECLARE def text; patched text;
  anchor constant text := E'      IF NOT FOUND OR v IS DISTINCT FROM r.result_version THEN kept := kept + 1; CONTINUE; END IF;\n      IF r.created THEN\n'
    || E'        IF EXISTS (SELECT 1 FROM public.contact_consents WHERE tenant_id = p_tenant AND contact_id = r.contact_id)';
  added constant text := E'      IF NOT FOUND OR v IS DISTINCT FROM r.result_version THEN kept := kept + 1; CONTINUE; END IF;\n'
    || E'      IF (r.created OR r.applied IS NOT NULL) AND public.crm_contact_rights_hold(p_tenant, r.contact_id) THEN kept := kept + 1; CONTINUE; END IF;\n'
    || E'      IF r.created THEN\n        IF EXISTS (SELECT 1 FROM public.contact_consents WHERE tenant_id = p_tenant AND contact_id = r.contact_id)';
BEGIN
  def := pg_catalog.pg_get_functiondef('public.rollback_crm_import(uuid,uuid)'::regprocedure);
  patched := pg_catalog.replace(def, anchor, added);
  IF pg_catalog.strpos(def, anchor) = 0 OR pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(added) - pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'rollback_crm_import: expected exactly one person version check';
  END IF;
  EXECUTE patched;
END $$;
-- Connect invitation dispatch needs no patch: connect_invitation_eligible sends only for a pending response, and the campaign_response_state
-- check makes a pending response carry no person link, so an invitation never reaches a person known to the CRM (restricted or not).
--> statement-breakpoint
-- Codex v22 finding 1 (deletion part): an invitation claim's decrypt audit kept the claiming user's id after account deletion. The 0157
-- check needs a non-null actor for a user claim, so deletion replaces the id with a fixed marker that names nobody; the row, its
-- purpose, ministry and record stay for the ministry's audit. Owner policies follow the 0136 erase-token pattern.
DO $$ DECLARE live text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$; BEGIN
  EXECUTE format($p$CREATE POLICY account_erase_actor_read ON public.connect_contact_decrypt_audit FOR SELECT TO %I
    USING (actor_kind = 'user' AND actor_id IN (nullif(current_setting('app.user_id', true), ''), 'former-member') AND %s)$p$, current_user, live);
  EXECUTE format($p$CREATE POLICY account_erase_actor_id ON public.connect_contact_decrypt_audit FOR UPDATE TO %I
    USING (actor_kind = 'user' AND actor_id = nullif(current_setting('app.user_id', true), '') AND %s)
    WITH CHECK (actor_kind = 'user' AND actor_id = 'former-member' AND %s)$p$, current_user, live, live);
END $$;
DO $$
DECLARE def text; patched text;
  anchor constant text := E'  DELETE FROM public.connect_claim_completions WHERE user_id = actor;\n';
  added constant text := E'  DELETE FROM public.connect_claim_completions WHERE user_id = actor;\n'
    || E'  UPDATE public.connect_contact_decrypt_audit SET actor_id = ''former-member'' WHERE actor_kind = ''user'' AND actor_id = actor;\n';
BEGIN
  def := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(def, anchor, added);
  IF pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(added) - pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'account_delete: expected exactly one connect_claim_completions delete to extend';
  END IF;
  EXECUTE patched;
END $$;
REVOKE ALL ON FUNCTION public.account_delete(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.account_delete(text) TO harvest_app;
