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
    WHEN p_kind = 'email' AND p_normalized ~ '^.+@.+$' THEN pg_catalog.substring(p_normalized FROM '@([^@]+)$')
    WHEN p_kind = 'phone' AND pg_catalog.length(pg_catalog.regexp_replace(p_normalized, '[^0-9]', '', 'g')) >= 4
      THEN pg_catalog.right(pg_catalog.regexp_replace(p_normalized, '[^0-9]', '', 'g'), 4)
  END
$$;

-- Every fingerprint of one input under every configured key version, current first ("<version>:<hex>").
CREATE FUNCTION public.crm_identifier_hashes(p_tenant uuid, p_kind text, p_use text, p_input text) RETURNS text[]
LANGUAGE plpgsql STABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
DECLARE keys jsonb; result text[];
BEGIN
  keys := nullif(pg_catalog.current_setting('app.crm_lookup_keys', true), '')::jsonb -> p_use;
  IF keys IS NULL OR pg_catalog.jsonb_typeof(keys) <> 'array' OR pg_catalog.jsonb_array_length(keys) NOT BETWEEN 1 AND 2
    OR p_kind NOT IN ('email', 'phone', 'social') OR p_use NOT IN ('lookup', 'domain', 'last4') OR EXISTS (
      SELECT FROM pg_catalog.jsonb_array_elements(keys) e(entry)
      WHERE pg_catalog.jsonb_typeof(entry) <> 'array' OR coalesce(entry->>0, '') !~ '^v[12]$' OR coalesce(entry->>1, '') !~ '^[a-f0-9]{64}$')
    THEN RAISE insufficient_privilege; END IF;
  SELECT pg_catalog.array_agg((entry->>0) || ':' || pg_catalog.encode(public.hmac(
      pg_catalog.convert_to(p_tenant::text || ':' || p_kind || ':' || p_input, 'UTF8'), pg_catalog.decode(entry->>1, 'hex'), 'sha256'), 'hex')
    ORDER BY position) INTO result
    FROM pg_catalog.jsonb_array_elements(keys) WITH ORDINALITY e(entry, position);
  RETURN result;
END $$;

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
ALTER TABLE public.contact_identifiers_unsealed ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_identifiers_unsealed FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.contact_identifiers_unsealed FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'harvest_app') THEN REVOKE ALL ON public.contact_identifiers_unsealed FROM harvest_app; END IF;
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'harvest_worker') THEN REVOKE ALL ON public.contact_identifiers_unsealed FROM harvest_worker; END IF;
END $$;
-- Only the migration owner (the operator's sealing command) reads and deletes them.
DO $$ BEGIN
  EXECUTE pg_catalog.format('CREATE POLICY unsealed_operator ON public.contact_identifiers_unsealed TO %I USING (true) WITH CHECK (true)', current_user);
END $$;
WITH moved AS (DELETE FROM public.contact_identifiers RETURNING tenant_id, id, contact_id, kind, value)
INSERT INTO public.contact_identifiers_unsealed (tenant_id, id, contact_id, kind, value) SELECT tenant_id, id, contact_id, kind, value FROM moved;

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
  ADD CONSTRAINT identifier_fingerprints CHECK (lookup_hash ~ '^v[12]:[a-f0-9]{64}$'
    AND (search_hash IS NULL OR search_hash ~ '^v[12]:[a-f0-9]{64}$') AND (kind <> 'social' OR search_hash IS NULL));
CREATE UNIQUE INDEX identifiers_tenant_kind_lookup_idx ON public.contact_identifiers (tenant_id, kind, lookup_hash);
CREATE INDEX identifiers_tenant_kind_search_idx ON public.contact_identifiers (tenant_id, kind, search_hash) WHERE search_hash IS NOT NULL;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'harvest_app') THEN
    GRANT SELECT, INSERT ON public.contact_identifiers TO harvest_app;
    GRANT UPDATE (contact_id, value_envelope, lookup_hash, search_hash) ON public.contact_identifiers TO harvest_app;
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
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text || ':crm-identifier:' || hashes[1], 0));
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
ALTER TABLE public.audit_logs ADD CONSTRAINT audit_system_actor CHECK (actor_id IS NOT NULL OR action IN (
  'followup.case.withdraw', 'followup.case.revoke', 'community.live.auto_close', 'community.moderation_report_expire',
  'newsletter.signup.confirmed', 'newsletter.unsubscribe.list', 'newsletter.unsubscribe.all', 'newsletter.withdrawal.propagated',
  'community.profile_save', 'community.profile_withdraw', 'community.profile_erase', 'crm.form.submit', 'bio.message.submit',
  'docs.trash.purge', 'blog.external.outcome', 'privacy.contact_decrypt'));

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
-- Readers and writers of contact_identifiers: matching by fingerprint, inserting from sealed bundles,
-- and scrubbing with values the application opened (audited) and the database verified.
SELECT pg_temp.crm_patch('public.erase_contact(uuid,uuid)'::regprocedure, ARRAY[
  'FROM public.contact_identifiers i', 'FROM public.crm_opened_identifiers(p_tenant, p_contact) i', '3']);
SELECT pg_temp.crm_patch('public.merge_contacts_before_nl02(uuid,uuid,uuid)'::regprocedure, ARRAY[
  'FROM public.contact_identifiers i', 'FROM public.crm_opened_identifiers(p_tenant, p_source) i', '2']);
SELECT pg_temp.crm_patch('public.ads_lead_convert(uuid)'::regprocedure, ARRAY[
  '((i.kind = ''email'' AND i.normalized_value = em) OR (i.kind = ''phone'' AND i.normalized_value = ph))', '((i.kind = ''email'' AND i.lookup_hash = ANY(public.crm_identifier_lookup(t, ''email'', em))) OR (i.kind = ''phone'' AND i.lookup_hash = ANY(public.crm_identifier_lookup(t, ''phone'', ph))))', '1',
  'INSERT INTO public.contact_identifiers(tenant_id, contact_id, kind, value, normalized_value)
      SELECT t, person, kind, value, value FROM (VALUES (''email'', em), (''phone'', ph)) i(kind, value) WHERE value IS NOT NULL;', 'PERFORM public.crm_identifier_insert(t, person, kind, value) FROM (VALUES (''email'', em), (''phone'', ph)) i(kind, value) WHERE value IS NOT NULL;', '1']);
SELECT pg_temp.crm_patch('public.apply_person_import_row(uuid,uuid,integer,uuid)'::regprocedure, ARRAY[
  'id.normalized_value=CASE WHEN id.kind=''social'' THEN lower(ltrim(coalesce(values_map->>''social'',''''),''@'')) ELSE coalesce(values_map->>id.kind,'''') END', 'id.lookup_hash=ANY(public.crm_identifier_lookup(p_tenant,id.kind,coalesce(values_map->>id.kind,'''')))', '3',
  ' val:=coalesce(values_map->>k,''''); norm:=CASE WHEN k=''social'' THEN lower(ltrim(val,''@'')) ELSE val END;
', ' val:=coalesce(values_map->>k,'''');
', '1',
  'INSERT INTO public.contact_identifiers(tenant_id,contact_id,kind,value,normalized_value) VALUES(p_tenant,candidate,k,val,norm);', 'PERFORM public.crm_identifier_insert(p_tenant,candidate,k,val);', '1']);
SELECT pg_temp.crm_patch('public.bio_submit_message_scoped(text,uuid,timestamp with time zone,text,text,text,text,text)'::regprocedure, ARRAY[
  'i.kind = ''email'' AND i.normalized_value = address_email)', 'i.kind = ''email'' AND i.lookup_hash = ANY(public.crm_identifier_lookup(tenant, ''email'', address_email)))', '1',
  'INSERT INTO public.contact_identifiers (tenant_id, contact_id, kind, value, normalized_value) VALUES (tenant, person, ''email'', address_email, address_email);', 'PERFORM public.crm_identifier_insert(tenant, person, ''email'', address_email);', '1']);
SELECT pg_temp.crm_patch('public.connect_associate_verified(uuid,uuid,text,text,text)'::regprocedure, ARRAY[
  'identifier.kind=''email'' AND identifier.normalized_value=lower(u.email)', 'identifier.kind=''email'' AND identifier.lookup_hash=ANY(public.crm_identifier_lookup(p_tenant,''email'',u.email))', '1',
  'INSERT INTO public.contact_identifiers(tenant_id,contact_id,kind,value,normalized_value) VALUES(p_tenant,person,''email'',u.email,lower(u.email));', 'PERFORM public.crm_identifier_insert(p_tenant,person,''email'',u.email);', '1',
  'kind=''email'' AND normalized_value=lower(u.email)', 'kind=''email'' AND lookup_hash=ANY(public.crm_identifier_lookup(p_tenant,''email'',u.email))', '1']);
SELECT pg_temp.crm_patch('public.crm_form_submit_scoped(text,uuid,uuid,timestamp with time zone,jsonb,text,uuid,text,text)'::regprocedure, ARRAY[
  '((i.kind = ''email'' AND i.normalized_value = address_email) OR (i.kind = ''phone'' AND i.normalized_value = phone))', '((i.kind = ''email'' AND i.lookup_hash = ANY(public.crm_identifier_lookup(tenant, ''email'', address_email))) OR (i.kind = ''phone'' AND i.lookup_hash = ANY(public.crm_identifier_lookup(tenant, ''phone'', phone))))', '2',
  'INSERT INTO public.contact_identifiers(tenant_id, contact_id, kind, value, normalized_value)
      SELECT tenant, person, kind, value, value FROM (VALUES (''email'',address_email), (''phone'',phone)) i(kind,value) WHERE value IS NOT NULL;', 'PERFORM public.crm_identifier_insert(tenant, person, kind, value) FROM (VALUES (''email'',address_email), (''phone'',phone)) i(kind,value) WHERE value IS NOT NULL;', '1',
  'INSERT INTO public.contact_identifiers(tenant_id, contact_id, kind, value, normalized_value)
        VALUES (tenant, person, ''social'', social, lower(ltrim(social, ''@''))) ON CONFLICT DO NOTHING;', 'PERFORM public.crm_identifier_insert(tenant, person, ''social'', social, true);', '1']);
SELECT pg_temp.crm_patch('public.newsletter_form_signup_start(text,uuid,uuid,text,text,text,text,text,text)'::regprocedure, ARRAY[
  'i.kind = ''email'' AND i.normalized_value = p_email', 'i.kind = ''email'' AND i.lookup_hash = ANY(public.crm_identifier_lookup(address.tenant_id, ''email'', p_email))', '1']);
SELECT pg_temp.crm_patch('public.nl02_start_signup(uuid,text,text,text)'::regprocedure, ARRAY[
  'i.kind=''email'' AND i.normalized_value=p_email', 'i.kind=''email'' AND i.lookup_hash=ANY(public.crm_identifier_lookup(form.tenant_id,''email'',p_email))', '1']);
SELECT pg_temp.crm_patch('public.nl02_accept_signup(text,text)'::regprocedure, ARRAY[
  'WHERE tenant_id=form.tenant_id AND kind=''email'' AND normalized_value=p_email', 'WHERE tenant_id=form.tenant_id AND kind=''email'' AND lookup_hash=ANY(public.crm_identifier_lookup(form.tenant_id,''email'',p_email))', '2',
  'INSERT INTO public.contact_identifiers(tenant_id,contact_id,kind,value,normalized_value)
        VALUES(form.tenant_id,contact,''email'',p_email,p_email);', 'PERFORM public.crm_identifier_insert(form.tenant_id,contact,''email'',p_email);', '1',
  'WHERE tenant_id=form.tenant_id AND contact_id=contact AND kind=''email'' AND normalized_value=p_email', 'WHERE tenant_id=form.tenant_id AND contact_id=contact AND kind=''email'' AND lookup_hash=ANY(public.crm_identifier_lookup(form.tenant_id,''email'',p_email))', '1']);
SELECT pg_temp.crm_patch('public.nl02_accept_form_signup(text,text)'::regprocedure, ARRAY[
  'WHERE tenant_id = pending.tenant_id AND kind = ''email'' AND normalized_value = p_email', 'WHERE tenant_id = pending.tenant_id AND kind = ''email'' AND lookup_hash = ANY(public.crm_identifier_lookup(pending.tenant_id, ''email'', p_email))', '2',
  'INSERT INTO public.contact_identifiers(tenant_id, contact_id, kind, value, normalized_value)
        VALUES (pending.tenant_id, contact, ''email'', p_email, p_email);', 'PERFORM public.crm_identifier_insert(pending.tenant_id, contact, ''email'', p_email);', '1',
  'WHERE tenant_id = pending.tenant_id AND contact_id = contact AND kind = ''email'' AND normalized_value = p_email', 'WHERE tenant_id = pending.tenant_id AND contact_id = contact AND kind = ''email'' AND lookup_hash = ANY(public.crm_identifier_lookup(pending.tenant_id, ''email'', p_email))', '1']);
