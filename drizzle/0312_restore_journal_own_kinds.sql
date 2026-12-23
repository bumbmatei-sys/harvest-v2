-- U01-11: the rest of what a person deletes for themselves (policy pack section 4a). NOT APPROVED YET: merge only after the founder has said yes to
-- each kind. Same rules as 0305: internal ids, a kind, a day; nothing is exported or switched on.
-- Unavailable dates are not recorded: that table is keyed by the date itself, so recording one would put a calendar date in the record.
-- A row's own key may be more than one column: their values are joined with ':'.
CREATE OR REPLACE FUNCTION public.restore_journal_own(p_table regclass, p_kind text, p_person text DEFAULT 'user_id', p_key text DEFAULT 'id') RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE wanted text[] := p_person || pg_catalog.string_to_array(p_key, ',');
BEGIN
  IF p_kind !~ '^own_[a-z_]+_deleted$' THEN RAISE EXCEPTION 'restore journal: kind % is not an own-item kind', p_kind; END IF;
  -- One table per kind (0305): replay keeps one table for each.
  IF EXISTS (SELECT FROM pg_catalog.pg_trigger t WHERE t.tgfoid = 'public.restore_journal_trigger()'::regprocedure
      AND pg_catalog.split_part(pg_catalog.encode(t.tgargs, 'escape'), '\000', 1) = p_kind) THEN
    RAISE EXCEPTION 'restore journal: kind % is already recorded', p_kind;
  END IF;
  IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid = p_table AND attname = ANY (wanted) AND NOT attisdropped) <> pg_catalog.cardinality(wanted) THEN
    RAISE EXCEPTION 'restore journal: % lacks one of %', p_table, wanted;
  END IF;
  EXECUTE pg_catalog.format('CREATE TRIGGER restore_journal AFTER DELETE ON %s FOR EACH ROW EXECUTE FUNCTION public.restore_journal_trigger(%L, %L, %L)', p_table, p_kind, p_person, p_key);
END $$;--> statement-breakpoint
DO $patch$
DECLARE definition text := pg_catalog.pg_get_functiondef('public.restore_journal_trigger()'::regprocedure);
  anchor constant text := 'pg_catalog.to_jsonb(OLD) ->> TG_ARGV[2]);';
BEGIN
  IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'restore journal: expected one own-item key in the trigger';
  END IF;
  EXECUTE pg_catalog.replace(definition, anchor, $new$(SELECT pg_catalog.string_agg(pg_catalog.to_jsonb(OLD) ->> k.name, ':' ORDER BY k.n)
      FROM pg_catalog.unnest(pg_catalog.string_to_array(TG_ARGV[2], ',')) WITH ORDINALITY AS k(name, n)));$new$);
END
$patch$;--> statement-breakpoint
SELECT public.restore_journal_own('public.home_churches', 'own_home_church_deleted', 'user_id', 'tenant_id');--> statement-breakpoint
SELECT public.restore_journal_own('public.church_follows', 'own_church_follow_deleted', 'user_id', 'tenant_id');--> statement-breakpoint
SELECT public.restore_journal_own('public.minister_profiles', 'own_minister_profile_deleted');--> statement-breakpoint
SELECT public.restore_journal_own('public.discover_saves', 'own_discover_save_deleted', 'user_id', 'resource_type,resource_id');--> statement-breakpoint
SELECT public.restore_journal_own('public.personal_reminders', 'own_reminder_deleted');--> statement-breakpoint
SELECT public.restore_journal_own('public.personal_pins', 'own_pin_deleted', 'user_id', 'item_type,item_id');--> statement-breakpoint
SELECT public.restore_journal_own('public.note_folders', 'own_note_folder_deleted');--> statement-breakpoint
SELECT public.restore_journal_own('public.catalog_notes', 'own_lesson_note_deleted', 'user_id', 'item_id,lesson_id');
