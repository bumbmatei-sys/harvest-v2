CREATE TABLE "minister_profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"display_name" text NOT NULL,
	"show_photo" boolean DEFAULT false NOT NULL,
	"roles" text[] DEFAULT '{}' NOT NULL,
	"skills" text[] DEFAULT '{}' NOT NULL,
	"languages" text[] DEFAULT '{}' NOT NULL,
	"about" text DEFAULT '' NOT NULL,
	"experience" text DEFAULT '' NOT NULL,
	"country" text,
	"region" text,
	"travel" boolean DEFAULT false NOT NULL,
	"online" boolean DEFAULT false NOT NULL,
	"availability" text DEFAULT 'not_accepting' NOT NULL,
	"available_until" date,
	"terms" text[] DEFAULT '{}' NOT NULL,
	"visibility" text DEFAULT 'hidden' NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"adult_confirmed_at" timestamp with time zone,
	"suspended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "minister_profiles_id_unique" UNIQUE("id"),
	CONSTRAINT "minister_profile_visibility" CHECK ("minister_profiles"."visibility" in ('hidden','churches','public') and "minister_profiles"."availability" in ('available','limited','not_accepting')),
	CONSTRAINT "minister_profile_adult" CHECK ("minister_profiles"."visibility" = 'hidden' or "minister_profiles"."paused" or "minister_profiles"."adult_confirmed_at" is not null),
	CONSTRAINT "minister_profile_lengths" CHECK (char_length("minister_profiles"."display_name") <= 80 and ("minister_profiles"."visibility" = 'hidden' or "minister_profiles"."paused" or char_length("minister_profiles"."display_name") >= 1) and char_length("minister_profiles"."about") <= 1000 and char_length("minister_profiles"."experience") <= 1500 and coalesce(char_length("minister_profiles"."region") <= 60, true)
    and cardinality("minister_profiles"."roles") <= 9 and cardinality("minister_profiles"."skills") <= 12 and cardinality("minister_profiles"."languages") <= 10 and cardinality("minister_profiles"."terms") <= 3),
	CONSTRAINT "minister_profile_roles" CHECK ("minister_profiles"."roles" <@ array['pastor','evangelist','missionary','teacher','worship_leader','musician','speaker','worker','volunteer']::text[] and "minister_profiles"."terms" <@ array['volunteer','honorarium','paid']::text[])
);
--> statement-breakpoint
ALTER TABLE "minister_profiles" ADD CONSTRAINT "minister_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "minister_profiles_listed" ON "minister_profiles" USING btree ("visibility","country") WHERE "minister_profiles"."visibility" <> 'hidden' and not "minister_profiles"."paused";
--> statement-breakpoint
-- Private to the person (row-level security by user). The app role writes its own row except the staff takedown mark, so a person cannot
-- lift a takedown. Nobody else reads this table directly: the directory reads through definer functions. In the data export and account deletion.
DO $$
DECLARE definition text; patched text;
  written constant text := 'user_id, display_name, show_photo, roles, skills, languages, about, experience, country, region, travel, online, availability, available_until, terms, visibility, paused, adult_confirmed_at, updated_at';
BEGIN
  ALTER TABLE public.minister_profiles ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.minister_profiles FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON public.minister_profiles FROM PUBLIC, harvest_app;
  GRANT SELECT, DELETE ON public.minister_profiles TO harvest_app;
  EXECUTE format('GRANT INSERT (%s), UPDATE (%s) ON public.minister_profiles TO harvest_app', written, written);
  EXECUTE format($p$CREATE POLICY own_profile ON public.minister_profiles TO harvest_app, %I
    USING (user_id = nullif(current_setting('app.user_id', true),''))
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true),''))$p$, current_user);
  -- A takedown stays with the account: the person cannot delete the marked row and start again (they can empty it). Account deletion, which
  -- runs as the migration owner, still removes it.
  CREATE POLICY keep_takedown ON public.minister_profiles AS RESTRICTIVE FOR DELETE TO harvest_app USING (suspended_at IS NULL);
  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'personalPins',$p$, $p$SELECT 'ministerProfile', coalesce(jsonb_agg(to_jsonb(m) - 'user_id'),'[]') FROM public.minister_profiles m WHERE m.user_id = actor
    UNION ALL SELECT 'personalPins',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing minister export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $p$DELETE FROM public.minister_profiles WHERE user_id = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing minister deletion anchor'; END IF;
  EXECUTE patched;
END $$;
