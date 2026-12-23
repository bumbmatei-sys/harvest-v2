-- A constant default rewrites no rows. The check is added NOT VALID so no scan runs under the table lock: every write is checked, and
-- existing rows hold the default.
ALTER TABLE "contacts" ADD COLUMN "kinds" text[] DEFAULT ARRAY[]::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contact_kinds" CHECK ("contacts"."kinds" <@ ARRAY['member', 'visitor', 'donor']::text[] and cardinality("contacts"."kinds") <= 3) NOT VALID;
--> statement-breakpoint
-- Erasing a person clears the label with the rest of their record.
CREATE FUNCTION public.contact_kinds_before_erase() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.erased_at IS NOT NULL THEN NEW.kinds := ARRAY[]::text[]; END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER contact_kinds_before_erase BEFORE UPDATE OF erased_at ON public.contacts FOR EACH ROW EXECUTE FUNCTION public.contact_kinds_before_erase();--> statement-breakpoint
-- A merge keeps both records' kinds on the kept person, copied before the source is erased (same insertion point as 0196).
DO $migration$
DECLARE
  original text := pg_catalog.pg_get_functiondef('public.merge_contacts_scoped(uuid, uuid, uuid)'::regprocedure);
  anchor constant text := '  merged := public.merge_contacts_before_crm_forms(p_tenant, p_target, p_source);';
  hook constant text := $hook$
  UPDATE public.contacts AS kept SET kinds = ARRAY(SELECT kind FROM pg_catalog.unnest(ARRAY['member', 'visitor', 'donor']) AS kind WHERE kind = ANY(kept.kinds || merged_away.kinds))
    FROM public.contacts AS merged_away
    WHERE kept.tenant_id = p_tenant AND kept.id = p_target AND merged_away.tenant_id = p_tenant AND merged_away.id = p_source;
$hook$;
  patched text := pg_catalog.replace(original, anchor, hook || anchor);
BEGIN
  IF pg_catalog.length(patched) - pg_catalog.length(original) <> pg_catalog.length(hook) THEN
    RAISE EXCEPTION '0315: expected one contact merge insertion point';
  END IF;
  EXECUTE patched;
END
$migration$;
--> statement-breakpoint
-- CSV import: a "Kind of person" cell ("Member, Donor"; also ; or |). Null when a word is not a kind. Each word is trimmed of the same
-- white space as the importer's cells (0031), which is what the preview trims, so a preview never passes a row the commit refuses.
CREATE FUNCTION public.crm_import_kinds(p_cell text) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH words AS (SELECT pg_catalog.lower(pg_catalog.btrim(word, U&'\0009\000a\000b\000c\000d\0020\00a0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200a\2028\2029\202f\205f\3000\feff')) AS word FROM pg_catalog.unnest(pg_catalog.regexp_split_to_array(coalesce(p_cell, ''), '[,;|]')) AS word)
  SELECT CASE WHEN EXISTS (SELECT 1 FROM words WHERE word <> '' AND word <> ALL (ARRAY['member', 'visitor', 'donor'])) THEN NULL
    ELSE ARRAY(SELECT kind FROM pg_catalog.unnest(ARRAY['member', 'visitor', 'donor']) AS kind WHERE kind IN (SELECT word FROM words)) END
$$;
--> statement-breakpoint
-- A new person gets the file's kinds; a matched person only when they have none yet ("fill"), and a rollback takes those back.
CREATE FUNCTION pg_temp.kinds_patch(target regprocedure, edits text[]) RETURNS void LANGUAGE plpgsql AS $$
DECLARE definition text := pg_catalog.pg_get_functiondef(target); i integer;
BEGIN
  FOR i IN 1..pg_catalog.array_length(edits, 1) BY 2 LOOP
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, edits[i], '')) <> pg_catalog.length(edits[i]) THEN
      RAISE EXCEPTION '0315: expected exactly one "%" in %', edits[i], target;
    END IF;
    definition := pg_catalog.replace(definition, edits[i], edits[i + 1]);
  END LOOP;
  EXECUTE definition;
END $$;
--> statement-breakpoint
SELECT pg_temp.kinds_patch('public.apply_person_import_row(uuid,uuid,integer,uuid)'::regprocedure, ARRAY[
  '(''name'',''email'',''phone'',''social'',''notes'',''company'',''title'')', '(''name'',''email'',''phone'',''social'',''notes'',''company'',''title'',''kinds'')',
  ' SELECT count(DISTINCT id.contact_id),(array_agg(DISTINCT id.contact_id))[1] INTO matches,candidate',
  ' IF public.crm_import_kinds(values_map->>''kinds'') IS NULL THEN RAISE EXCEPTION ''invalid person row'' USING ERRCODE=''22023''; END IF;
 SELECT count(DISTINCT id.contact_id),(array_agg(DISTINCT id.contact_id))[1] INTO matches,candidate',
  'IF c.notes='''' AND coalesce(values_map->>''notes'','''')<>'''' THEN',
  'IF c.kinds=ARRAY[]::text[] AND public.crm_import_kinds(values_map->>''kinds'')<>ARRAY[]::text[] THEN
 UPDATE public.contacts SET kinds=public.crm_import_kinds(values_map->>''kinds'') WHERE tenant_id=p_tenant AND id=candidate;
 delta:=delta || ''{"kinds":true}'';
 END IF;
 IF c.notes='''' AND coalesce(values_map->>''notes'','''')<>'''' THEN',
  ' FOREACH k IN ARRAY ARRAY[''email'',''phone'',''social''] LOOP',
  ' IF public.crm_import_kinds(values_map->>''kinds'')<>ARRAY[]::text[] AND (was_created OR delta ? ''kinds'') THEN
 IF was_created THEN UPDATE public.contacts SET kinds=public.crm_import_kinds(values_map->>''kinds'') WHERE tenant_id=p_tenant AND id=candidate; END IF;
 INSERT INTO public.audit_logs(tenant_id,actor_id,action,target_id,metadata) VALUES(p_tenant,actor,''contact.kinds_update'',candidate::text,
 jsonb_build_object(''added'',array_to_string(public.crm_import_kinds(values_map->>''kinds''),'',''),''removed'','''',''importId'',p_import));
 END IF;
 FOREACH k IN ARRAY ARRAY[''email'',''phone'',''social''] LOOP']);
--> statement-breakpoint
SELECT pg_temp.kinds_patch('public.rollback_crm_import(uuid,uuid)'::regprocedure, ARRAY[
  'IF coalesce((r.applied->>''notes'')::boolean, false) THEN',
  'IF coalesce((r.applied->>''kinds'')::boolean, false) THEN
          UPDATE public.contacts SET kinds = ARRAY[]::text[] WHERE tenant_id = p_tenant AND id = r.contact_id;
        END IF;
        IF coalesce((r.applied->>''notes'')::boolean, false) THEN']);
