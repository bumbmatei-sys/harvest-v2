CREATE TABLE "note_folders" (
	"user_id" text NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "note_folders_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "personal_notes" (
	"user_id" text NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"folder_id" uuid,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"source" jsonb,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_notes_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "note_folders" ADD CONSTRAINT "note_folders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_notes" ADD CONSTRAINT "personal_notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_notes" ADD CONSTRAINT "personal_notes_user_id_folder_id_note_folders_user_id_id_fk" FOREIGN KEY ("user_id","folder_id") REFERENCES "public"."note_folders"("user_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
DO $$
DECLARE rel text; definition text; patched text;
BEGIN
  FOREACH rel IN ARRAY ARRAY['note_folders','personal_notes'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', rel);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', rel);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO harvest_app', rel);
    EXECUTE format($p$CREATE POLICY own_notes ON public.%I TO harvest_app, %I
      USING (user_id = nullif(current_setting('app.user_id', true),''))
      WITH CHECK (user_id = nullif(current_setting('app.user_id', true),''))$p$, rel, current_user);
  END LOOP;
  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'courseNotes',$p$, $p$SELECT 'personalNotes', coalesce(jsonb_agg(to_jsonb(n) - 'user_id'),'[]') FROM public.personal_notes n WHERE n.user_id = actor
    UNION ALL SELECT 'noteFolders', coalesce(jsonb_agg(to_jsonb(f) - 'user_id'),'[]') FROM public.note_folders f WHERE f.user_id = actor
    UNION ALL SELECT 'courseNotes',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing notes export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := replace(definition, 'DELETE FROM public.catalog_notes WHERE user_id = actor;', $p$DELETE FROM public.personal_notes WHERE user_id = actor;
  DELETE FROM public.note_folders WHERE user_id = actor;
  DELETE FROM public.catalog_notes WHERE user_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing notes deletion anchor'; END IF;
  EXECUTE patched;
END $$;
--> statement-breakpoint
-- Keep content listings consistent with the file resolver in 0243.
DO $$
DECLARE
  definition text := pg_get_functiondef('public.catalog_access(text,text,uuid)'::regprocedure);
  predicate text := $p$AND f.visibility='private' AND f.status='ready'$p$;
BEGIN
  IF length(definition) - length(replace(definition, predicate || '));', '')) <> length(predicate || '));') THEN
    RAISE EXCEPTION 'expected one catalog content file predicate';
  END IF;
  EXECUTE replace(definition, predicate || '));', predicate || ' AND NOT f.social_upload));');
END $$;
