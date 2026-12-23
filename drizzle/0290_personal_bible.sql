CREATE TABLE "personal_bible_saved" (
	"user_id" text NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"version" text NOT NULL,
	"book" text NOT NULL,
	"chapter" integer NOT NULL,
	"verse" integer NOT NULL,
	"end_verse" integer NOT NULL,
	"color" text,
	"body" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_bible_saved_user_id_id_pk" PRIMARY KEY("user_id","id"),
	CONSTRAINT "personal_bible_saved_kind" CHECK ("personal_bible_saved"."kind" in ('bookmark', 'highlight', 'reflection')),
	CONSTRAINT "personal_bible_saved_passage" CHECK ("personal_bible_saved"."version" ~ '^[A-Z0-9]{2,12}$' and "personal_bible_saved"."book" ~ '^[A-Z0-9]{3}$' and "personal_bible_saved"."chapter" between 1 and 200 and "personal_bible_saved"."verse" between 1 and 200 and "personal_bible_saved"."end_verse" between "personal_bible_saved"."verse" and 200),
	CONSTRAINT "personal_bible_saved_content" CHECK (("personal_bible_saved"."kind" = 'highlight') = ("personal_bible_saved"."color" is not null) and ("personal_bible_saved"."color" is null or "personal_bible_saved"."color" in ('sage', 'sand', 'blue', 'violet', 'rose')) and ("personal_bible_saved"."kind" = 'reflection') = ("personal_bible_saved"."body" is not null) and ("personal_bible_saved"."body" is null or char_length("personal_bible_saved"."body") between 1 and 5000))
);
--> statement-breakpoint
ALTER TABLE "personal_bible_saved" ADD CONSTRAINT "personal_bible_saved_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "personal_bible_saved_mark_idx" ON "personal_bible_saved" USING btree ("user_id","kind","version","book","chapter","verse","end_verse") WHERE "personal_bible_saved"."kind" <> 'reflection';--> statement-breakpoint
CREATE INDEX "personal_bible_saved_chapter_idx" ON "personal_bible_saved" USING btree ("user_id","version","book","chapter");
--> statement-breakpoint
-- Private to the person: only they read or write what they saved in the Bible (row-level security by user), and both their data export and account deletion include it.
DO $$
DECLARE definition text; patched text;
BEGIN
  ALTER TABLE public.personal_bible_saved ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.personal_bible_saved FORCE ROW LEVEL SECURITY;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_bible_saved TO harvest_app;
  EXECUTE format($p$CREATE POLICY own_bible_saved ON public.personal_bible_saved TO harvest_app, %I
    USING (user_id = nullif(current_setting('app.user_id', true),''))
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true),''))$p$, current_user);
  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'personalPins',$p$, $p$SELECT 'personalBibleSaved', coalesce(jsonb_agg(to_jsonb(s) - 'user_id'),'[]') FROM public.personal_bible_saved s WHERE s.user_id = actor
    UNION ALL SELECT 'personalPins',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing bible export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $p$DELETE FROM public.personal_bible_saved WHERE user_id = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing bible deletion anchor'; END IF;
  EXECUTE patched;
END $$;
--> statement-breakpoint
-- No new rows for a deleted account (0282).
SELECT public.account_guard_table('public.personal_bible_saved', 'user_id');
