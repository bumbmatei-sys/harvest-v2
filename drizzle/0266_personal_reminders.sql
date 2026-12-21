CREATE TABLE "personal_reminders" (
	"user_id" text NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"due_on" date NOT NULL,
	"due_time" text,
	"done_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_reminders_user_id_id_pk" PRIMARY KEY("user_id","id"),
	CONSTRAINT "personal_reminders_title" CHECK (char_length("personal_reminders"."title") between 1 and 200),
	CONSTRAINT "personal_reminders_time" CHECK ("personal_reminders"."due_time" is null or "personal_reminders"."due_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);
--> statement-breakpoint
ALTER TABLE "personal_reminders" ADD CONSTRAINT "personal_reminders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "personal_reminders_user_due_idx" ON "personal_reminders" USING btree ("user_id","due_on");
--> statement-breakpoint
-- Private to the person: only they read or write their reminders (row-level security by user, as personal notes), and both their data export and account deletion include them.
DO $$
DECLARE definition text; patched text;
BEGIN
  ALTER TABLE public.personal_reminders ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.personal_reminders FORCE ROW LEVEL SECURITY;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_reminders TO harvest_app;
  EXECUTE format($p$CREATE POLICY own_reminders ON public.personal_reminders TO harvest_app, %I
    USING (user_id = nullif(current_setting('app.user_id', true),''))
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true),''))$p$, current_user);
  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'personalNotes',$p$, $p$SELECT 'personalReminders', coalesce(jsonb_agg(to_jsonb(r) - 'user_id'),'[]') FROM public.personal_reminders r WHERE r.user_id = actor
    UNION ALL SELECT 'personalNotes',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing reminders export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := replace(definition, 'DELETE FROM public.personal_notes WHERE user_id = actor;', $p$DELETE FROM public.personal_reminders WHERE user_id = actor;
  DELETE FROM public.personal_notes WHERE user_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing reminders deletion anchor'; END IF;
  EXECUTE patched;
END $$;
