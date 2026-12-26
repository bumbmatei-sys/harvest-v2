-- A file on a service's part (sheet music, slides): what was shared keeps its own pointer, like the rest of the shared copy.
ALTER TABLE "service_shared_parts" ADD COLUMN "file_id" uuid;--> statement-breakpoint
ALTER TABLE "service_shared_parts" ADD CONSTRAINT "service_shared_parts_tenant_id_file_id_files_tenant_id_id_fk" FOREIGN KEY ("tenant_id","file_id") REFERENCES "public"."files"("tenant_id","id") ON DELETE SET NULL ("file_id") ON UPDATE no action;--> statement-breakpoint
-- Sharing copies the file with the part.
DO $$
DECLARE definition text; patched text;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.service_share(uuid,uuid,integer)'::regprocedure);
  patched := pg_catalog.replace(definition, $a$title, minutes, who, role_id, song_key, note)$a$, $b$title, minutes, who, role_id, song_key, note, file_id)$b$);
  patched := pg_catalog.replace(patched, $a$CASE WHEN p.note_shared THEN p.note ELSE '' END$a$, $b$CASE WHEN p.note_shared THEN p.note ELSE '' END, CASE WHEN p.file_shared THEN p.file_id END$b$);
  IF definition = patched OR pg_catalog.strpos(patched, 'p.file_shared') = 0 OR pg_catalog.strpos(patched, 'note, file_id)') = 0 THEN RAISE EXCEPTION 'service files: unexpected service_share'; END IF;
  EXECUTE patched;
END $$;
