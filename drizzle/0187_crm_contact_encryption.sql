-- HC-DEC5 part 2 (policy pack §6, approved 27 Nov 2026): CRM email addresses, phone numbers and social handles
-- are stored only as application-sealed envelopes. Duplicate checks and search use keyed fingerprints
-- (src/server/crm-contact-crypto.ts). The database never sees an encryption key; for its own matching it gets the
-- derived fingerprint keys as the transaction-local setting app.crm_lookup_keys, like the newsletter suppression keys.
--
-- Settings the application sets inside a transaction before calling a function below:
--   app.crm_lookup_keys  {"lookup":[["v2","<hex>"],["v1","<hex>"]],"domain":[...],"last4":[...]}, current version first.
--   app.crm_sealed       {"<kind>":{"id":"<uuid>","check":"<sha256 of kind:normalized>","envelope":{...}}} for values a
--                        function may insert. The check ties each envelope to the exact normalized value it was sealed for.
--   app.crm_opened       [{"id":"<identifier uuid>","normalized":"<value>"}] for functions that need the plain value of an
--                        existing identifier (erasure scrub, merge, newsletter sending). Each entry is verified against the
--                        stored fingerprint before use.

CREATE FUNCTION public.crm_identifier_normalize(p_kind text, p_value text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  -- Same rule as normalizeIdentifier in crm-contact-crypto.ts.
  SELECT CASE p_kind
    WHEN 'email' THEN pg_catalog.lower(pg_catalog.btrim(p_value))
    WHEN 'social' THEN pg_catalog.lower(pg_catalog.ltrim(pg_catalog.btrim(p_value), '@'))
    WHEN 'phone' THEN pg_catalog.regexp_replace(pg_catalog.btrim(p_value), '[[:space:]().-]', '', 'g')
  END
$$;

CREATE FUNCTION public.crm_identifier_search_part(p_kind text, p_normalized text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  -- Same rule as searchPart in crm-contact-crypto.ts: the email domain, or the last four phone digits.
  SELECT CASE
    WHEN p_kind = 'email' AND p_normalized ~ '^.+@[^@]+[.][^@]+$' THEN pg_catalog.substring(p_normalized, '@([^@]+)$')
    WHEN p_kind = 'phone' AND pg_catalog.length(pg_catalog.regexp_replace(p_normalized, '[^0-9]', '', 'g')) >= 4
      THEN pg_catalog.right(pg_catalog.regexp_replace(p_normalized, '[^0-9]', '', 'g'), 4)
  END
$$;

-- Every fingerprint of one input under every configured key version, current first ("<version>:<hex>").
-- pgcrypto's hmac is bound by its extension schema (as 0073 does), without widening the function search path.
DO $migration$
DECLARE crypto_schema name;
BEGIN
  SELECT n.nspname INTO crypto_schema FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'pgcrypto';
  IF crypto_schema IS NULL OR pg_catalog.to_regprocedure(pg_catalog.format('%I.hmac(bytea,bytea,text)', crypto_schema)) IS NULL THEN
    RAISE EXCEPTION 'crm_contact_encryption requires pgcrypto hmac(bytea,bytea,text)';
  END IF;
  EXECUTE pg_catalog.format($definition$
CREATE FUNCTION public.crm_identifier_hashes(p_tenant uuid, p_kind text, p_use text, p_input text) RETURNS text[]
LANGUAGE plpgsql STABLE STRICT SET search_path = pg_catalog, pg_temp AS $fn$
DECLARE keys jsonb; result text[];
BEGIN
  keys := nullif(pg_catalog.current_setting('app.crm_lookup_keys', true), '')::jsonb -> p_use;
  IF keys IS NULL OR pg_catalog.jsonb_typeof(keys) <> 'array' OR pg_catalog.jsonb_array_length(keys) NOT BETWEEN 1 AND 2
    OR p_kind NOT IN ('email', 'phone', 'social') OR p_use NOT IN ('lookup', 'domain', 'last4') OR EXISTS (
      SELECT FROM pg_catalog.jsonb_array_elements(keys) e(entry)
      WHERE pg_catalog.jsonb_typeof(entry) <> 'array' OR coalesce(entry->>0, '') !~ '^v[1-9]$' OR coalesce(entry->>1, '') !~ '^[a-f0-9]{64}$')
    THEN RAISE insufficient_privilege; END IF;
  SELECT pg_catalog.array_agg((entry->>0) || ':' || pg_catalog.encode(%I.hmac(
      pg_catalog.convert_to(p_tenant::text || ':' || p_kind || ':' || p_input, 'UTF8'), pg_catalog.decode(entry->>1, 'hex'), 'sha256'::text), 'hex')
    ORDER BY position) INTO result
    FROM pg_catalog.jsonb_array_elements(keys) WITH ORDINALITY e(entry, position);
  RETURN result;
END $fn$;
  $definition$, crypto_schema);
END $migration$;

-- Exact-match fingerprints for a raw value (normalized here). NULL in, NULL out, so "= ANY(...)" stays false.
CREATE FUNCTION public.crm_identifier_lookup(p_tenant uuid, p_kind text, p_value text) RETURNS text[]
LANGUAGE sql STABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.crm_identifier_hashes(p_tenant, p_kind, 'lookup', public.crm_identifier_normalize(p_kind, p_value))
$$;

--> statement-breakpoint
-- Existing rows hold plain text that only the application can seal. They move to a table no application role can
-- read; `npm run crm:seal-identifiers` seals them back (docs/runbooks/crm-contact-keys.md) and deletes each row it moves.
CREATE TABLE public.contact_identifiers_unsealed (
  tenant_id uuid NOT NULL, id uuid NOT NULL, contact_id uuid NOT NULL, kind text NOT NULL, value text NOT NULL,
  moved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX contact_identifiers_unsealed_contact_idx ON public.contact_identifiers_unsealed (tenant_id, contact_id);
ALTER TABLE public.contact_identifiers_unsealed ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_identifiers_unsealed FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.contact_identifiers_unsealed FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'harvest_app') THEN REVOKE ALL ON public.contact_identifiers_unsealed FROM harvest_app; END IF;
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'harvest_worker') THEN REVOKE ALL ON public.contact_identifiers_unsealed FROM harvest_worker; END IF;
END $$;
-- Only the migration owner (the operator's sealing command) reads and deletes them.
DO $$ BEGIN
  -- The owner reads quarantine rows across ministries only under the maintenance flag (the move below and the sealing
  -- command), and otherwise only the current ministry's (erasure, merge and import rollback run in a ministry scope).
  EXECUTE pg_catalog.format($p$CREATE POLICY unsealed_operator ON public.contact_identifiers_unsealed TO %I
    USING (pg_catalog.current_setting('app.crm_maintenance', true) = 'on' OR tenant_id = nullif(pg_catalog.current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK (pg_catalog.current_setting('app.crm_maintenance', true) = 'on' OR tenant_id = nullif(pg_catalog.current_setting('app.tenant_id', true), '')::uuid)$p$, current_user);
  -- The operator's sealing and key-rotation command works across ministries only while it says so for its transaction.
  EXECUTE pg_catalog.format($p$CREATE POLICY identifiers_maintenance ON public.contact_identifiers TO %I
    USING (pg_catalog.current_setting('app.crm_maintenance', true) = 'on') WITH CHECK (pg_catalog.current_setting('app.crm_maintenance', true) = 'on')$p$, current_user);
END $$;
-- Row security is forced on contact_identifiers, so the owner moves every ministry's rows under the maintenance policy.
SELECT pg_catalog.set_config('app.crm_maintenance', 'on', true);
WITH moved AS (DELETE FROM public.contact_identifiers RETURNING tenant_id, id, contact_id, kind, value)
INSERT INTO public.contact_identifiers_unsealed (tenant_id, id, contact_id, kind, value) SELECT tenant_id, id, contact_id, kind, value FROM moved;
DO $$ BEGIN
  IF EXISTS (SELECT FROM public.contact_identifiers) THEN RAISE EXCEPTION 'contact identifiers were not all moved to quarantine'; END IF;
END $$;
SELECT pg_catalog.set_config('app.crm_maintenance', '', true);

ALTER TABLE public.contact_identifiers DROP CONSTRAINT identifier_value_length;
DROP INDEX public.identifiers_tenant_kind_value_idx;
ALTER TABLE public.contact_identifiers DROP COLUMN value, DROP COLUMN normalized_value,
  ADD COLUMN value_envelope jsonb NOT NULL, ADD COLUMN lookup_hash text NOT NULL, ADD COLUMN search_hash text;
ALTER TABLE public.contact_identifiers ALTER COLUMN id DROP DEFAULT;
ALTER TABLE public.contact_identifiers
  ADD CONSTRAINT identifier_envelope CHECK (pg_catalog.jsonb_typeof(value_envelope) = 'object'
    AND value_envelope->>'purpose' = 'crm-identifier' AND value_envelope->>'version' = '1'
    AND value_envelope->>'binding' = 'crm-identifier:' || id::text || ':' || kind
    AND pg_catalog.octet_length(value_envelope::text) <= 4000),
  ADD CONSTRAINT identifier_fingerprints CHECK (lookup_hash ~ '^v[1-9]:[a-f0-9]{64}$'
    AND (search_hash IS NULL OR search_hash ~ '^v[1-9]:[a-f0-9]{64}$') AND (kind <> 'social' OR search_hash IS NULL));
-- The envelope binds the row id and kind, not the ministry: a row never changes ministry, id or kind.
CREATE FUNCTION public.crm_identifier_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.id IS DISTINCT FROM OLD.id OR NEW.kind IS DISTINCT FROM OLD.kind
    OR NEW.value_envelope->>'binding' IS DISTINCT FROM OLD.value_envelope->>'binding' THEN
    RAISE EXCEPTION 'crm identifier ministry, id and kind are immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.crm_identifier_immutable() FROM PUBLIC;
CREATE TRIGGER crm_identifier_immutable BEFORE UPDATE ON public.contact_identifiers FOR EACH ROW EXECUTE FUNCTION public.crm_identifier_immutable();
CREATE UNIQUE INDEX identifiers_tenant_kind_lookup_idx ON public.contact_identifiers (tenant_id, kind, lookup_hash);
CREATE INDEX identifiers_tenant_kind_search_idx ON public.contact_identifiers (tenant_id, kind, search_hash) WHERE search_hash IS NOT NULL;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'harvest_app') THEN
    -- No envelope or fingerprint is ever updated by the app (only the owner's rotation job does), so only the person
    -- link stays updatable; the table-wide UPDATE granted in 0006 is withdrawn.
    REVOKE UPDATE ON public.contact_identifiers FROM harvest_app;
    GRANT SELECT, INSERT ON public.contact_identifiers TO harvest_app;
    GRANT UPDATE (contact_id) ON public.contact_identifiers TO harvest_app;
    IF pg_catalog.has_table_privilege('harvest_app', 'public.contact_identifiers', 'UPDATE') THEN
      RAISE EXCEPTION 'harvest_app still holds table-wide UPDATE on contact_identifiers (granted by another role)';
    END IF;
  END IF;
END $$;

--> statement-breakpoint
-- Inserts one identifier from the sealed bundle in app.crm_sealed. Refuses a bundle that was sealed for another value,
-- a wrong binding, and a value whose fingerprint exists under any key version (rotation-safe uniqueness).
CREATE FUNCTION public.crm_identifier_insert(p_tenant uuid, p_contact uuid, p_kind text, p_value text, p_skip_existing boolean DEFAULT false)
RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE sealed jsonb; normalized text := public.crm_identifier_normalize(p_kind, p_value); hashes text[]; part text; search text;
BEGIN
  IF normalized IS NULL OR normalized = '' THEN RETURN false; END IF;
  sealed := nullif(pg_catalog.current_setting('app.crm_sealed', true), '')::jsonb -> p_kind;
  IF sealed IS NULL OR coalesce(sealed->>'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    OR sealed->>'check' IS DISTINCT FROM pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_kind || ':' || normalized, 'UTF8')), 'hex')
    OR sealed->'envelope'->>'binding' IS DISTINCT FROM 'crm-identifier:' || (sealed->>'id') || ':' || p_kind
    THEN RAISE insufficient_privilege USING MESSAGE = 'crm identifier is not sealed'; END IF;
  hashes := public.crm_identifier_hashes(p_tenant, p_kind, 'lookup', normalized);
  -- Lock every fingerprint of the value in a fixed order, so two writers on different key-version sets still meet.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text || ':crm-identifier:' || h, 0))
    FROM pg_catalog.unnest(hashes) h ORDER BY h;
  IF EXISTS (SELECT FROM public.contact_identifiers WHERE tenant_id = p_tenant AND kind = p_kind AND lookup_hash = ANY(hashes)) THEN
    IF p_skip_existing THEN RETURN false; END IF;
    RAISE unique_violation USING MESSAGE = 'identifier already belongs to a contact', CONSTRAINT = 'identifiers_tenant_kind_lookup_idx';
  END IF;
  part := public.crm_identifier_search_part(p_kind, normalized);
  IF part IS NOT NULL THEN
    search := (public.crm_identifier_hashes(p_tenant, p_kind, CASE p_kind WHEN 'email' THEN 'domain' ELSE 'last4' END, part))[1];
  END IF;
  INSERT INTO public.contact_identifiers (tenant_id, id, contact_id, kind, value_envelope, lookup_hash, search_hash)
    VALUES (p_tenant, (sealed->>'id')::uuid, p_contact, p_kind, sealed->'envelope', hashes[1], search);
  RETURN true;
END $$;

-- The identifiers of one contact with their plain values from app.crm_opened, each verified against its stored
-- fingerprint. Every identifier of the contact must be present, so a scrub or a send never silently misses one.
CREATE FUNCTION public.crm_opened_identifiers(p_tenant uuid, p_contact uuid, p_kind text DEFAULT NULL)
RETURNS TABLE (tenant_id uuid, id uuid, contact_id uuid, kind text, normalized_value text)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE opened jsonb := coalesce(nullif(pg_catalog.current_setting('app.crm_opened', true), '')::jsonb, '[]'::jsonb);
BEGIN
  IF pg_catalog.jsonb_typeof(opened) <> 'array' THEN RAISE insufficient_privilege; END IF;
  IF EXISTS (SELECT FROM public.contact_identifiers i WHERE i.tenant_id = p_tenant AND i.contact_id = p_contact
      AND (p_kind IS NULL OR i.kind = p_kind) AND NOT EXISTS (
      SELECT FROM pg_catalog.jsonb_array_elements(opened) o(entry)
      WHERE o.entry->>'id' = i.id::text AND pg_catalog.jsonb_typeof(o.entry->'normalized') = 'string'
        AND i.lookup_hash = ANY(public.crm_identifier_hashes(p_tenant, i.kind, 'lookup', o.entry->>'normalized'))))
    THEN RAISE insufficient_privilege USING MESSAGE = 'crm identifiers are not opened'; END IF;
  RETURN QUERY SELECT i.tenant_id, i.id, i.contact_id, i.kind, o.entry->>'normalized'
    FROM public.contact_identifiers i JOIN pg_catalog.jsonb_array_elements(opened) o(entry) ON o.entry->>'id' = i.id::text
    WHERE i.tenant_id = p_tenant AND i.contact_id = p_contact AND (p_kind IS NULL OR i.kind = p_kind);
END $$;

REVOKE ALL ON FUNCTION public.crm_identifier_normalize(text, text), public.crm_identifier_search_part(text, text),
  public.crm_identifier_hashes(uuid, text, text, text), public.crm_identifier_lookup(uuid, text, text),
  public.crm_identifier_insert(uuid, uuid, text, text, boolean), public.crm_opened_identifiers(uuid, uuid, text) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'harvest_app') THEN
    GRANT EXECUTE ON FUNCTION public.crm_identifier_normalize(text, text), public.crm_identifier_search_part(text, text),
      public.crm_identifier_hashes(uuid, text, text, text), public.crm_identifier_lookup(uuid, text, text),
      public.crm_identifier_insert(uuid, uuid, text, text, boolean), public.crm_opened_identifiers(uuid, uuid, text) TO harvest_app;
  END IF;
END $$;

--> statement-breakpoint
-- Decrypt audit rows that the database writes when it releases ciphertext to a worker carry no user.
ALTER TABLE public.audit_logs DROP CONSTRAINT audit_system_actor;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_system_actor" CHECK ("audit_logs"."actor_id" is not null or "audit_logs"."action" in ('followup.case.withdraw', 'followup.case.revoke', 'community.live.auto_close', 'community.moderation_report_expire', 'newsletter.signup.confirmed', 'newsletter.unsubscribe.list', 'newsletter.unsubscribe.all', 'newsletter.withdrawal.propagated', 'community.profile_save', 'community.profile_withdraw', 'community.profile_erase', 'crm.form.submit', 'bio.message.submit', 'docs.trash.purge', 'blog.external.outcome', 'privacy.contact_decrypt'));

-- A preference link keeps the suppression fingerprint of the address it was issued for, so one-click unsubscribe
-- can record the suppression without the plain address. The proof binds the identifier row, which a changed address replaces.
ALTER TABLE public.newsletter_preference_tokens ADD COLUMN suppression_hash text, ADD COLUMN suppression_key_version text,
  ADD CONSTRAINT newsletter_preference_token_suppression CHECK ((suppression_hash IS NULL) = (suppression_key_version IS NULL)
    AND (suppression_hash IS NULL OR suppression_hash ~ '^[0-9a-f]{64}$'));

--> statement-breakpoint
-- Patch helper: every needle must occur exactly the expected number of times.
CREATE FUNCTION pg_temp.crm_patch(p_target regprocedure, p_patches text[]) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE def text := pg_catalog.pg_get_functiondef(p_target); i integer; found integer; expected integer;
BEGIN
  FOR i IN 1 .. pg_catalog.array_length(p_patches, 1) / 3 LOOP
    expected := p_patches[3 * i]::integer;
    found := (pg_catalog.length(def) - pg_catalog.length(pg_catalog.replace(def, p_patches[3 * i - 2], ''))) / pg_catalog.length(p_patches[3 * i - 2]);
    IF found <> expected THEN RAISE EXCEPTION '%: patch % expected % occurrence(s), found %', p_target, i, expected, found; END IF;
    def := pg_catalog.replace(def, p_patches[3 * i - 2], p_patches[3 * i - 1]);
  END LOOP;
  EXECUTE def;
END $$;

--> statement-breakpoint
-- Readers and writers of contact_identifiers: matching by fingerprint, inserting from sealed bundles, and using
-- values the application opened (audited) and the database verified. Preference links prove the identifier row and keep
-- the suppression fingerprint, so one-click unsubscribe needs no plain address. Also the Codex v22 review finding 2:
-- the dispatch decrypt audit records the response id, like request, claim and rotation.
-- Rows still waiting in quarantine (moved by this migration, not yet sealed) are part of the person too: erasure scrubs
-- with them, deletes them, merge moves them to the survivor, and a deleted person's quarantine rows go with them.
CREATE FUNCTION public.crm_unsealed_identifiers(p_tenant uuid, p_contact uuid)
RETURNS TABLE (tenant_id uuid, id uuid, contact_id uuid, kind text, normalized_value text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT u.tenant_id, u.id, u.contact_id, u.kind, public.crm_identifier_normalize(u.kind, u.value)
    FROM public.contact_identifiers_unsealed u WHERE u.tenant_id = p_tenant AND u.contact_id = p_contact
$$;
REVOKE ALL ON FUNCTION public.crm_unsealed_identifiers(uuid, uuid) FROM PUBLIC;
CREATE FUNCTION public.crm_unsealed_forget() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := pg_catalog.current_setting('app.crm_maintenance', true);
BEGIN
  -- A person can be deleted outside a ministry scope (an owner job), so the delete opens the maintenance policy for
  -- this statement only and restores the caller's value.
  PERFORM pg_catalog.set_config('app.crm_maintenance', 'on', true);
  DELETE FROM public.contact_identifiers_unsealed WHERE tenant_id = OLD.tenant_id AND contact_id = OLD.id;
  PERFORM pg_catalog.set_config('app.crm_maintenance', coalesce(previous, ''), true);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.crm_unsealed_forget() FROM PUBLIC;
CREATE TRIGGER crm_unsealed_forget AFTER DELETE ON public.contacts FOR EACH ROW EXECUTE FUNCTION public.crm_unsealed_forget();
SELECT pg_temp.crm_patch('public.rollback_crm_import(uuid,uuid)'::regprocedure, ARRAY[
  '        DELETE FROM public.contact_identifiers WHERE tenant_id = p_tenant AND contact_id = r.contact_id
          AND kind IN (SELECT jsonb_array_elements_text(coalesce(r.applied->''identifiers'', ''[]''::jsonb)));',
  '        DELETE FROM public.contact_identifiers WHERE tenant_id = p_tenant AND contact_id = r.contact_id
          AND kind IN (SELECT jsonb_array_elements_text(coalesce(r.applied->''identifiers'', ''[]''::jsonb)));
        -- Only an import completed before its values were quarantined can have filled a quarantined value; a later
        -- import filled sealed rows, and the person''s own quarantined value stays.
        DELETE FROM public.contact_identifiers_unsealed WHERE tenant_id = p_tenant AND contact_id = r.contact_id
          AND moved_at > coalesce(imp.completed_at, imp.updated_at)
          AND kind IN (SELECT jsonb_array_elements_text(coalesce(r.applied->''identifiers'', ''[]''::jsonb)));', '1']);
SELECT pg_temp.crm_patch('public.erase_contact(uuid,uuid)'::regprocedure, ARRAY[
  'FROM public.contact_identifiers i', 'FROM (SELECT * FROM public.crm_opened_identifiers(p_tenant, p_contact)
        UNION ALL SELECT * FROM public.crm_unsealed_identifiers(p_tenant, p_contact)) i', '3',
  'DELETE FROM public.contact_identifiers WHERE tenant_id = p_tenant AND contact_id = p_contact;',
  'DELETE FROM public.contact_identifiers WHERE tenant_id = p_tenant AND contact_id = p_contact;
    DELETE FROM public.contact_identifiers_unsealed WHERE tenant_id = p_tenant AND contact_id = p_contact;', '1']);
SELECT pg_temp.crm_patch('public.merge_contacts_before_nl02(uuid,uuid,uuid)'::regprocedure, ARRAY[
  -- The survivor keeps its own value of a kind, sealed or still quarantined; the source's value of that kind is dropped.
  '      AND NOT EXISTS (SELECT 1 FROM public.contact_identifiers t WHERE t.tenant_id = p_tenant AND t.contact_id = p_target AND t.kind = s.kind)',
  '      AND NOT EXISTS (SELECT 1 FROM public.contact_identifiers t WHERE t.tenant_id = p_tenant AND t.contact_id = p_target AND t.kind = s.kind)
      AND NOT EXISTS (SELECT 1 FROM public.contact_identifiers_unsealed q WHERE q.tenant_id = p_tenant AND q.contact_id = p_target AND q.kind = s.kind)', '1',
  'FROM public.contact_identifiers i', 'FROM (SELECT * FROM public.crm_opened_identifiers(p_tenant, p_source)
        UNION ALL SELECT * FROM public.crm_unsealed_identifiers(p_tenant, p_source)) i', '2',
  'GET DIAGNOSTICS dropped_identifiers = ROW_COUNT;',
  'GET DIAGNOSTICS dropped_identifiers = ROW_COUNT;
  -- Quarantined values follow the sealed rule: a kind the survivor already has (sealed or quarantined) is dropped.
  WITH gone AS (DELETE FROM public.contact_identifiers_unsealed s WHERE s.tenant_id = p_tenant AND s.contact_id = p_source AND (
      EXISTS (SELECT 1 FROM public.contact_identifiers t WHERE t.tenant_id = p_tenant AND t.contact_id = p_target AND t.kind = s.kind)
      OR EXISTS (SELECT 1 FROM public.contact_identifiers_unsealed t WHERE t.tenant_id = p_tenant AND t.contact_id = p_target AND t.kind = s.kind)
      OR EXISTS (SELECT 1 FROM public.contact_identifiers_unsealed o WHERE o.tenant_id = p_tenant AND o.contact_id = p_source AND o.kind = s.kind AND o.id < s.id))
    RETURNING 1) SELECT dropped_identifiers + count(*) INTO dropped_identifiers FROM gone;
  UPDATE public.contact_identifiers_unsealed SET contact_id = p_target WHERE tenant_id = p_tenant AND contact_id = p_source;', '1']);
SELECT pg_temp.crm_patch('public.ads_lead_convert(uuid)'::regprocedure, ARRAY[
  '((i.kind = ''email'' AND i.normalized_value = em) OR (i.kind = ''phone'' AND i.normalized_value = ph))', '((i.kind = ''email'' AND i.lookup_hash = ANY((SELECT public.crm_identifier_lookup(t, ''email'', em))::text[])) OR (i.kind = ''phone'' AND i.lookup_hash = ANY((SELECT public.crm_identifier_lookup(t, ''phone'', ph))::text[])))', '1',
  'INSERT INTO public.contact_identifiers(tenant_id, contact_id, kind, value, normalized_value)
      SELECT t, person, kind, value, value FROM (VALUES (''email'', em), (''phone'', ph)) i(kind, value) WHERE value IS NOT NULL;', 'PERFORM public.crm_identifier_insert(t, person, kind, value) FROM (VALUES (''email'', em), (''phone'', ph)) i(kind, value) WHERE value IS NOT NULL;', '1']);
-- Every exact-match fingerprint of an import row's email, phone and handle. It does not read the identifier row, so the
-- row lookups below evaluate it once and use the (tenant, kind, lookup_hash) index; a fingerprint covers its own kind.
CREATE FUNCTION public.crm_import_row_lookup(p_tenant uuid, p_values jsonb) RETURNS text[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(pg_catalog.array_agg(hash), '{}'::text[]) FROM (VALUES ('email'), ('phone'), ('social')) k(kind)
    CROSS JOIN LATERAL pg_catalog.unnest(public.crm_identifier_lookup(p_tenant, k.kind, nullif(p_values->>k.kind, ''))) hash
$$;
REVOKE ALL ON FUNCTION public.crm_import_row_lookup(uuid, jsonb) FROM PUBLIC;
SELECT pg_temp.crm_patch('public.apply_person_import_row(uuid,uuid,integer,uuid)'::regprocedure, ARRAY[
  'id.normalized_value=CASE WHEN id.kind=''social'' THEN lower(ltrim(coalesce(values_map->>''social'',''''),''@'')) ELSE coalesce(values_map->>id.kind,'''') END', 'id.kind=ANY(''{email,phone,social}''::text[]) AND id.lookup_hash=ANY((SELECT public.crm_import_row_lookup(p_tenant,values_map))::text[])', '3',
  ' val:=coalesce(values_map->>k,''''); norm:=CASE WHEN k=''social'' THEN lower(ltrim(val,''@'')) ELSE val END;
', ' val:=coalesce(values_map->>k,'''');
', '1',
  'INSERT INTO public.contact_identifiers(tenant_id,contact_id,kind,value,normalized_value) VALUES(p_tenant,candidate,k,val,norm);', 'PERFORM public.crm_identifier_insert(p_tenant,candidate,k,val);', '1']);
SELECT pg_temp.crm_patch('public.bio_submit_message_scoped(text,uuid,timestamp with time zone,text,text,text,text,text)'::regprocedure, ARRAY[
  'i.kind = ''email'' AND i.normalized_value = address_email)', 'i.kind = ''email'' AND i.lookup_hash = ANY((SELECT public.crm_identifier_lookup(tenant, ''email'', address_email))::text[]))', '1',
  'INSERT INTO public.contact_identifiers (tenant_id, contact_id, kind, value, normalized_value) VALUES (tenant, person, ''email'', address_email, address_email);', 'PERFORM public.crm_identifier_insert(tenant, person, ''email'', address_email);', '1']);
SELECT pg_temp.crm_patch('public.connect_associate_verified(uuid,uuid,text,text,text)'::regprocedure, ARRAY[
  'identifier.kind=''email'' AND identifier.normalized_value=lower(u.email)', 'identifier.kind=''email'' AND identifier.lookup_hash=ANY((SELECT public.crm_identifier_lookup(p_tenant,''email'',u.email))::text[])', '1',
  'INSERT INTO public.contact_identifiers(tenant_id,contact_id,kind,value,normalized_value) VALUES(p_tenant,person,''email'',u.email,lower(u.email));', 'PERFORM public.crm_identifier_insert(p_tenant,person,''email'',u.email);', '1',
  'kind=''email'' AND normalized_value=lower(u.email)', 'kind=''email'' AND lookup_hash=ANY((SELECT public.crm_identifier_lookup(p_tenant,''email'',u.email))::text[])', '1']);
SELECT pg_temp.crm_patch('public.crm_form_submit_scoped(text,uuid,uuid,timestamp with time zone,jsonb,text,uuid,text,text)'::regprocedure, ARRAY[
  '((i.kind = ''email'' AND i.normalized_value = address_email) OR (i.kind = ''phone'' AND i.normalized_value = phone))', '((i.kind = ''email'' AND i.lookup_hash = ANY((SELECT public.crm_identifier_lookup(tenant, ''email'', address_email))::text[])) OR (i.kind = ''phone'' AND i.lookup_hash = ANY((SELECT public.crm_identifier_lookup(tenant, ''phone'', phone))::text[])))', '2',
  'INSERT INTO public.contact_identifiers(tenant_id, contact_id, kind, value, normalized_value)
      SELECT tenant, person, kind, value, value FROM (VALUES (''email'',address_email), (''phone'',phone)) i(kind,value) WHERE value IS NOT NULL;', 'PERFORM public.crm_identifier_insert(tenant, person, kind, value) FROM (VALUES (''email'',address_email), (''phone'',phone)) i(kind,value) WHERE value IS NOT NULL;', '1',
  'INSERT INTO public.contact_identifiers(tenant_id, contact_id, kind, value, normalized_value)
        VALUES (tenant, person, ''social'', social, lower(ltrim(social, ''@''))) ON CONFLICT DO NOTHING;', 'PERFORM public.crm_identifier_insert(tenant, person, ''social'', social, true);', '1']);
SELECT pg_temp.crm_patch('public.newsletter_form_signup_start(text,uuid,uuid,text,text,text,text,text,text)'::regprocedure, ARRAY[
  'i.kind = ''email'' AND i.normalized_value = p_email', 'i.kind = ''email'' AND i.lookup_hash = ANY((SELECT public.crm_identifier_lookup(address.tenant_id, ''email'', p_email))::text[])', '1']);
SELECT pg_temp.crm_patch('public.nl02_start_signup(uuid,text,text,text)'::regprocedure, ARRAY[
  'i.kind=''email'' AND i.normalized_value=p_email', 'i.kind=''email'' AND i.lookup_hash=ANY((SELECT public.crm_identifier_lookup(form.tenant_id,''email'',p_email))::text[])', '1']);
SELECT pg_temp.crm_patch('public.nl02_accept_signup(text,text)'::regprocedure, ARRAY[
  'WHERE tenant_id=form.tenant_id AND kind=''email'' AND normalized_value=p_email', 'WHERE tenant_id=form.tenant_id AND kind=''email'' AND lookup_hash=ANY((SELECT public.crm_identifier_lookup(form.tenant_id,''email'',p_email))::text[])', '2',
  'INSERT INTO public.contact_identifiers(tenant_id,contact_id,kind,value,normalized_value)
        VALUES(form.tenant_id,contact,''email'',p_email,p_email);', 'PERFORM public.crm_identifier_insert(form.tenant_id,contact,''email'',p_email);', '1',
  'WHERE tenant_id=form.tenant_id AND contact_id=contact AND kind=''email'' AND normalized_value=p_email', 'WHERE tenant_id=form.tenant_id AND contact_id=contact AND kind=''email'' AND lookup_hash=ANY((SELECT public.crm_identifier_lookup(form.tenant_id,''email'',p_email))::text[])', '1']);
SELECT pg_temp.crm_patch('public.nl02_accept_form_signup(text,text)'::regprocedure, ARRAY[
  'WHERE tenant_id = pending.tenant_id AND kind = ''email'' AND normalized_value = p_email', 'WHERE tenant_id = pending.tenant_id AND kind = ''email'' AND lookup_hash = ANY((SELECT public.crm_identifier_lookup(pending.tenant_id, ''email'', p_email))::text[])', '2',
  'INSERT INTO public.contact_identifiers(tenant_id, contact_id, kind, value, normalized_value)
        VALUES (pending.tenant_id, contact, ''email'', p_email, p_email);', 'PERFORM public.crm_identifier_insert(pending.tenant_id, contact, ''email'', p_email);', '1',
  'WHERE tenant_id = pending.tenant_id AND contact_id = contact AND kind = ''email'' AND normalized_value = p_email', 'WHERE tenant_id = pending.tenant_id AND contact_id = contact AND kind = ''email'' AND lookup_hash = ANY((SELECT public.crm_identifier_lookup(pending.tenant_id, ''email'', p_email))::text[])', '1']);
SELECT pg_temp.crm_patch('public.newsletter_delivery_authorize(uuid,uuid,uuid,text)'::regprocedure, ARRAY[
  '    SELECT i.id,i.normalized_value INTO address FROM public.contact_identifiers i
      WHERE i.tenant_id=p_tenant AND i.contact_id=contact.id AND i.kind=''email'' FOR SHARE;', '    PERFORM 1 FROM public.contact_identifiers i
      WHERE i.tenant_id=p_tenant AND i.contact_id=contact.id AND i.kind=''email'' FOR SHARE;
    SELECT i.id,i.normalized_value INTO address FROM public.crm_opened_identifiers(p_tenant,contact.id,''email'') i;', '1',
  '  INSERT INTO public.newsletter_preference_tokens(token_hash,tenant_id,subscriber_id,list_id,scope,email_proof,expires_at)
    VALUES(public.nl02_hash(p_nonce),p_tenant,subscriber.id,d.list_id,''list'',
      public.nl02_hash(p_nonce||'':''||address.normalized_value),clock_timestamp()+interval ''30 days'');', '  INSERT INTO public.newsletter_preference_tokens(token_hash,tenant_id,subscriber_id,list_id,scope,email_proof,expires_at,suppression_hash,suppression_key_version)
    SELECT public.nl02_hash(p_nonce),p_tenant,subscriber.id,d.list_id,''list'',
      public.nl02_hash(p_nonce||'':identifier:''||address.id::text),clock_timestamp()+interval ''30 days'',k.address_hash,k.key_version
      FROM public.newsletter_suppression_digests(p_tenant,address.normalized_value) k WHERE k.write_key;', '1']);
SELECT pg_temp.crm_patch('public.newsletter_automation_authorize(uuid,uuid,uuid,text)'::regprocedure, ARRAY[
  'consent uuid; address text;', 'consent uuid; address text; address_id uuid;', '1',
  '    SELECT normalized_value INTO address FROM public.contact_identifiers WHERE tenant_id = p_tenant AND contact_id = person.id AND kind = ''email'' ORDER BY id LIMIT 1;', '    SELECT i.id, i.normalized_value INTO address_id, address FROM public.crm_opened_identifiers(p_tenant, person.id, ''email'') i LIMIT 1;', '1',
  '  INSERT INTO public.newsletter_preference_tokens(token_hash, tenant_id, subscriber_id, list_id, scope, email_proof, expires_at)
    VALUES (public.nl02_hash(p_nonce), p_tenant, subscriber.id, r.list_id, ''list'', public.nl02_hash(p_nonce || '':'' || address), clock_timestamp() + interval ''30 days'');', '  INSERT INTO public.newsletter_preference_tokens(token_hash, tenant_id, subscriber_id, list_id, scope, email_proof, expires_at, suppression_hash, suppression_key_version)
    SELECT public.nl02_hash(p_nonce), p_tenant, subscriber.id, r.list_id, ''list'', public.nl02_hash(p_nonce || '':identifier:'' || address_id::text), clock_timestamp() + interval ''30 days'', k.address_hash, k.key_version
      FROM public.newsletter_suppression_digests(p_tenant, address) k WHERE k.write_key;', '1']);
SELECT pg_temp.crm_patch('public.newsletter_preference_issue(uuid,uuid,uuid,text,text)'::regprocedure, ARRAY[
  '  email text;
', '  email text; email_id uuid;
', '1',
  '  SELECT i.normalized_value INTO email FROM public.newsletter_subscribers s JOIN public.contact_identifiers i
    ON i.tenant_id=s.tenant_id AND i.contact_id=s.contact_id AND i.kind=''email''', '  SELECT i.id,i.normalized_value INTO email_id,email FROM public.newsletter_subscribers s
    CROSS JOIN LATERAL public.crm_opened_identifiers(s.tenant_id,s.contact_id,''email'') i', '1',
  '  INSERT INTO public.newsletter_preference_tokens(token_hash,tenant_id,subscriber_id,list_id,scope,email_proof,expires_at)
    VALUES(public.nl02_hash(p_nonce),p_tenant,p_subscriber,p_list,p_scope,
      public.nl02_hash(p_nonce||'':''||email),clock_timestamp()+interval ''30 days'');', '  INSERT INTO public.newsletter_preference_tokens(token_hash,tenant_id,subscriber_id,list_id,scope,email_proof,expires_at,suppression_hash,suppression_key_version)
    SELECT public.nl02_hash(p_nonce),p_tenant,p_subscriber,p_list,p_scope,
      public.nl02_hash(p_nonce||'':identifier:''||email_id::text),clock_timestamp()+interval ''30 days'',k.address_hash,k.key_version
      FROM public.newsletter_suppression_digests(p_tenant,email) k WHERE k.write_key;', '1']);
SELECT pg_temp.crm_patch('public.nl02_apply_unsubscribe(text,text)'::regprocedure, ARRAY[
  '  SELECT normalized_value INTO email FROM public.contact_identifiers
    WHERE tenant_id=token.tenant_id AND contact_id=contact AND kind=''email'';
  IF public.nl02_hash(p_nonce||'':''||email) IS DISTINCT FROM token.email_proof THEN RETURN; END IF;', '  SELECT id::text INTO email FROM public.contact_identifiers
    WHERE tenant_id=token.tenant_id AND contact_id=contact AND kind=''email'';
  IF public.nl02_hash(p_nonce||'':identifier:''||email) IS DISTINCT FROM token.email_proof OR token.suppression_hash IS NULL THEN RETURN; END IF;', '1',
  '  SELECT * INTO STRICT fingerprint FROM public.newsletter_suppression_digests(token.tenant_id,email) WHERE write_key;
  PERFORM public.newsletter_record_suppression(token.tenant_id,token.list_id,
    fingerprint.address_hash,fingerprint.key_version,''unsubscribe'',clock_timestamp());', '  PERFORM public.newsletter_record_suppression(token.tenant_id,token.list_id,
    token.suppression_hash,token.suppression_key_version,''unsubscribe'',clock_timestamp());', '1']);
SELECT pg_temp.crm_patch('public.newsletter_current_eligibility(uuid,uuid,date,date)'::regprocedure, ARRAY[
  'AND i.id IS NOT NULL AND public.newsletter_address_block(d.tenant_id,i.normalized_value,d.list_id) IS NULL', 'AND i.id IS NOT NULL AND NOT EXISTS (SELECT FROM public.newsletter_suppressions sp WHERE sp.tenant_id=d.tenant_id
        AND sp.scope IN (''00000000-0000-0000-0000-000000000000'',d.list_id) AND sp.key_version=d.attempted_key_version AND sp.address_hash=d.attempted_address_hash)', '1']);
SELECT pg_temp.crm_patch('public.connect_invitation_reserve_scoped(uuid)'::regprocedure, ARRAY[
  '''attempt'',i.attempts+1);', '''attempt'',i.attempts+1,''responseId'',i.response_id);', '1']);
-- Owner-role policies above read app.crm_maintenance and app.crm_release: every definer that clears scope flags clears them too.
-- Both resets list every such flag (0153 pattern); account_self_reset keeps app.user_id by design.
SELECT pg_temp.crm_patch('public.blog_scope_clear()'::regprocedure, ARRAY[
  '''app.connect_invite_worker'',', '''app.connect_invite_worker'',''app.crm_maintenance'',''app.crm_release'',', '1']);
SELECT pg_temp.crm_patch('public.account_self_reset()'::regprocedure, ARRAY[
  '''app.connect_invite_worker'',', '''app.connect_invite_worker'',''app.crm_maintenance'',''app.crm_release'',', '1']);
SELECT pg_temp.crm_patch('public.connect_invitation_reserve(uuid)'::regprocedure, ARRAY[
  'PERFORM public.connect_audit_contact_open((answer->>''tenant'')::uuid, (answer->>''id'')::uuid,', 'PERFORM public.connect_audit_contact_open((answer->>''tenant'')::uuid, (answer->>''responseId'')::uuid,', '1',
  '  RETURN answer;', '  RETURN answer - ''responseId'';', '1']);

--> statement-breakpoint
-- Worker sends: the database releases the ciphertext of the one address a leased delivery or automation step needs, and
-- commits a counts-only decrypt audit row first. The worker opens it and passes the value back through app.crm_opened.
DO $$ BEGIN
  EXECUTE pg_catalog.format($p$CREATE POLICY crm_release_audit ON public.audit_logs FOR INSERT TO %I WITH CHECK (
    session_user = 'harvest_worker' AND current_setting('app.crm_release', true) = 'on' AND actor_id IS NULL AND target_id IS NULL
    AND action = 'privacy.contact_decrypt' AND metadata->>'count' = '1'
    AND metadata->>'purpose' IN ('newsletter-delivery', 'newsletter-automation'))$p$, current_user);
END $$;

CREATE FUNCTION public.crm_release_identifier(p_tenant uuid, p_contact uuid, p_purpose text) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE identifier record;
BEGIN
  SELECT i.id, i.value_envelope INTO identifier FROM public.contact_identifiers i
    WHERE i.tenant_id = p_tenant AND i.contact_id = p_contact AND i.kind = 'email';
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM pg_catalog.set_config('app.crm_release', 'on', true);
  INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata)
    VALUES (p_tenant, NULL, 'privacy.contact_decrypt', NULL, pg_catalog.jsonb_build_object('purpose', p_purpose, 'count', '1'));
  PERFORM pg_catalog.set_config('app.crm_release', '', true);
  RETURN pg_catalog.jsonb_build_object('id', identifier.id, 'envelope', identifier.value_envelope);
END $$;
REVOKE ALL ON FUNCTION public.crm_release_identifier(uuid, uuid, text) FROM PUBLIC;

CREATE FUNCTION public.newsletter_delivery_address(p_tenant uuid, p_key uuid, p_lease uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE person uuid; result jsonb;
BEGIN
  IF session_user <> 'harvest_worker' THEN RAISE insufficient_privilege; END IF;
  PERFORM pg_catalog.set_config('app.nl_send_worker', 'on', true);
  PERFORM pg_catalog.set_config('app.nl02_private', 'on', true);
  PERFORM pg_catalog.set_config('app.nl_send_tenant', p_tenant::text, true);
  SELECT s.contact_id INTO person FROM public.newsletter_deliveries d
    JOIN public.newsletter_subscribers s ON s.tenant_id = d.tenant_id AND s.id = d.subscriber_id
    WHERE d.tenant_id = p_tenant AND d.id = p_key AND d.lease = p_lease AND d.lease_until > pg_catalog.clock_timestamp() AND d.state = 'queued';
  IF person IS NOT NULL THEN result := public.crm_release_identifier(p_tenant, person, 'newsletter-delivery'); END IF;
  PERFORM pg_catalog.set_config('app.nl_send_tenant', '', true);
  PERFORM pg_catalog.set_config('app.nl02_private', '', true);
  PERFORM pg_catalog.set_config('app.nl_send_worker', '', true);
  RETURN result;
END $$;

CREATE FUNCTION public.newsletter_automation_address(p_tenant uuid, p_run uuid, p_lease uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE person uuid; result jsonb;
BEGIN
  IF session_user <> 'harvest_worker' THEN RAISE insufficient_privilege; END IF;
  PERFORM pg_catalog.set_config('app.nl_auto_private', 'on', true);
  PERFORM pg_catalog.set_config('app.nl_send_worker', 'on', true);
  PERFORM pg_catalog.set_config('app.nl_send_tenant', p_tenant::text, true);
  PERFORM pg_catalog.set_config('app.nl02_private', 'on', true);
  PERFORM pg_catalog.set_config('app.nl02_tenant', p_tenant::text, true);
  SELECT r.contact_id INTO person FROM public.newsletter_automation_runs r
    WHERE r.tenant_id = p_tenant AND r.id = p_run AND r.lease = p_lease AND r.lease_until > pg_catalog.clock_timestamp()
      AND r.state = 'active' AND r.attempt_id IS NULL;
  IF person IS NOT NULL THEN result := public.crm_release_identifier(p_tenant, person, 'newsletter-automation'); END IF;
  PERFORM pg_catalog.set_config('app.nl02_tenant', '', true);
  PERFORM pg_catalog.set_config('app.nl02_private', '', true);
  PERFORM pg_catalog.set_config('app.nl_send_tenant', '', true);
  PERFORM pg_catalog.set_config('app.nl_send_worker', '', true);
  PERFORM pg_catalog.set_config('app.nl_auto_private', '', true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.newsletter_delivery_address(uuid, uuid, uuid), public.newsletter_automation_address(uuid, uuid, uuid) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'harvest_app') THEN
    REVOKE ALL ON FUNCTION public.newsletter_delivery_address(uuid, uuid, uuid), public.newsletter_automation_address(uuid, uuid, uuid) FROM harvest_app;
  END IF;
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'harvest_worker') THEN
    GRANT EXECUTE ON FUNCTION public.newsletter_delivery_address(uuid, uuid, uuid), public.newsletter_automation_address(uuid, uuid, uuid) TO harvest_worker;
  END IF;
END $$;
