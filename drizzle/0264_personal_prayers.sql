CREATE TABLE "personal_prayers" (
	"user_id" text NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"answered_at" timestamp with time zone,
	"last_prayed_on" date,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_prayers_user_id_id_pk" PRIMARY KEY("user_id","id"),
	CONSTRAINT "personal_prayers_title" CHECK (char_length("title") BETWEEN 1 AND 200),
	CONSTRAINT "personal_prayers_body" CHECK (char_length("body") <= 5000)
);
--> statement-breakpoint
ALTER TABLE "personal_prayers" ADD CONSTRAINT "personal_prayers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "personal_prayers_user_idx" ON "personal_prayers" USING btree ("user_id","created_at" DESC);--> statement-breakpoint
-- Private to the person: only they read or write their prayers (row-level security by user, as personal notes), and both their data export and account deletion include them.
DO $$
DECLARE definition text; patched text;
BEGIN
  ALTER TABLE public.personal_prayers ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.personal_prayers FORCE ROW LEVEL SECURITY;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_prayers TO harvest_app;
  EXECUTE format($p$CREATE POLICY own_prayers ON public.personal_prayers TO harvest_app, %I
    USING (user_id = nullif(current_setting('app.user_id', true),''))
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true),''))$p$, current_user);
  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'personalNotes',$p$, $p$SELECT 'personalPrayers', coalesce(jsonb_agg(to_jsonb(p) - 'user_id'),'[]') FROM public.personal_prayers p WHERE p.user_id = actor
    UNION ALL SELECT 'personalNotes',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing prayers export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := replace(definition, 'DELETE FROM public.personal_notes WHERE user_id = actor;', $p$DELETE FROM public.personal_prayers WHERE user_id = actor;
  DELETE FROM public.personal_notes WHERE user_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing prayers deletion anchor'; END IF;
  EXECUTE patched;
END $$;
