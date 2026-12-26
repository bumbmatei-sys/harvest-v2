CREATE TABLE "personal_pins" (
	"user_id" text NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"item_type" text NOT NULL,
	"item_id" uuid NOT NULL,
	"note_id" uuid GENERATED ALWAYS AS (case when item_type = 'note' then item_id end) STORED,
	"prayer_id" uuid GENERATED ALWAYS AS (case when item_type = 'prayer' then item_id end) STORED,
	"reminder_id" uuid GENERATED ALWAYS AS (case when item_type = 'reminder' then item_id end) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_pins_user_id_id_pk" PRIMARY KEY("user_id","id"),
	CONSTRAINT "personal_pins_type" CHECK ("personal_pins"."item_type" in ('note', 'prayer', 'reminder'))
);
--> statement-breakpoint
ALTER TABLE "personal_pins" ADD CONSTRAINT "personal_pins_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_pins" ADD CONSTRAINT "personal_pins_note_fk" FOREIGN KEY ("user_id","note_id") REFERENCES "public"."personal_notes"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_pins" ADD CONSTRAINT "personal_pins_prayer_fk" FOREIGN KEY ("user_id","prayer_id") REFERENCES "public"."personal_prayers"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_pins" ADD CONSTRAINT "personal_pins_reminder_fk" FOREIGN KEY ("user_id","reminder_id") REFERENCES "public"."personal_reminders"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "personal_pins_user_item_idx" ON "personal_pins" USING btree ("user_id","item_type","item_id");--> statement-breakpoint
CREATE INDEX "personal_pins_user_created_idx" ON "personal_pins" USING btree ("user_id","created_at" DESC NULLS LAST,"id");
--> statement-breakpoint
DO $$
DECLARE definition text; patched text;
BEGIN
  ALTER TABLE public.personal_pins ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.personal_pins FORCE ROW LEVEL SECURITY;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_pins TO harvest_app;
  EXECUTE format($p$CREATE POLICY own_pins ON public.personal_pins TO harvest_app, %I
    USING (user_id = nullif(current_setting('app.user_id', true),''))
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true),''))$p$, current_user);
  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'personalReminders',$p$, $p$SELECT 'personalPins', coalesce(jsonb_agg(to_jsonb(r) - ARRAY['user_id','note_id','prayer_id','reminder_id']),'[]') FROM public.personal_pins r WHERE r.user_id = actor
    UNION ALL SELECT 'personalReminders',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing pins export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := replace(definition, 'DELETE FROM public.personal_reminders WHERE user_id = actor;', $p$DELETE FROM public.personal_pins WHERE user_id = actor;
  DELETE FROM public.personal_reminders WHERE user_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing pins deletion anchor'; END IF;
  EXECUTE patched;
END $$;
