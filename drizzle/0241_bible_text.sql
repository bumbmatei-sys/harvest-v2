CREATE TABLE "bible_books" (
	"version_code" text NOT NULL,
	"position" integer NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "bible_books_version_code_position_pk" PRIMARY KEY("version_code","position"),
	CONSTRAINT "bible_book_code" UNIQUE("version_code","code"),
	CONSTRAINT "bible_book_position" CHECK ("bible_books"."position" > 0)
);
--> statement-breakpoint
CREATE TABLE "bible_chapters" (
	"version_code" text NOT NULL,
	"book_position" integer NOT NULL,
	"number" integer NOT NULL,
	CONSTRAINT "bible_chapters_version_code_book_position_number_pk" PRIMARY KEY("version_code","book_position","number"),
	CONSTRAINT "bible_chapter_number" CHECK ("bible_chapters"."number" > 0)
);
--> statement-breakpoint
CREATE TABLE "bible_languages" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bible_verses" (
	"version_code" text NOT NULL,
	"book_position" integer NOT NULL,
	"chapter" integer NOT NULL,
	"number" integer NOT NULL,
	"text" text NOT NULL,
	"headings" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"italics" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "bible_verses_version_code_book_position_chapter_number_pk" PRIMARY KEY("version_code","book_position","chapter","number"),
	CONSTRAINT "bible_verse_number" CHECK ("bible_verses"."number" > 0)
);
--> statement-breakpoint
CREATE TABLE "bible_versions" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"language_code" text NOT NULL,
	"license_name" text NOT NULL,
	"license_url" text NOT NULL,
	"attribution_text" text NOT NULL,
	"source_url" text NOT NULL,
	"source_edition" text NOT NULL,
	"source_sha256" text NOT NULL,
	"license_review" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	CONSTRAINT "bible_version_status" CHECK ("bible_versions"."status" in ('draft', 'published', 'retired'))
);
--> statement-breakpoint
ALTER TABLE "bible_books" ADD CONSTRAINT "bible_books_version_code_bible_versions_code_fk" FOREIGN KEY ("version_code") REFERENCES "public"."bible_versions"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bible_chapters" ADD CONSTRAINT "bible_chapter_book_fk" FOREIGN KEY ("version_code","book_position") REFERENCES "public"."bible_books"("version_code","position") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bible_verses" ADD CONSTRAINT "bible_verse_chapter_fk" FOREIGN KEY ("version_code","book_position","chapter") REFERENCES "public"."bible_chapters"("version_code","book_position","number") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bible_versions" ADD CONSTRAINT "bible_versions_language_code_bible_languages_code_fk" FOREIGN KEY ("language_code") REFERENCES "public"."bible_languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bible_verses_english_search_idx" ON "bible_verses" USING gin (to_tsvector('pg_catalog.english'::regconfig, "text"));--> statement-breakpoint
CREATE INDEX "bible_verses_simple_search_idx" ON "bible_verses" USING gin (to_tsvector('pg_catalog.simple'::regconfig, "text"));--> statement-breakpoint
CREATE INDEX "bible_versions_language_idx" ON "bible_versions" USING btree ("language_code","code");
--> statement-breakpoint
-- The migration owner imports reviewed files. The app can only read published translations.
DO $$
DECLARE relation_name text;
BEGIN
  FOREACH relation_name IN ARRAY ARRAY['bible_languages', 'bible_versions', 'bible_books', 'bible_chapters', 'bible_verses'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation_name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', relation_name);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, harvest_app', relation_name);
    EXECUTE format('GRANT SELECT ON public.%I TO harvest_app', relation_name);
    EXECUTE format('CREATE POLICY bible_import ON public.%I TO %I USING (true) WITH CHECK (true)', relation_name, current_user);
  END LOOP;
END $$;
--> statement-breakpoint
CREATE POLICY bible_published ON public.bible_versions FOR SELECT TO harvest_app
  USING (status = 'published');
--> statement-breakpoint
CREATE POLICY bible_published ON public.bible_languages FOR SELECT TO harvest_app
  USING (EXISTS (SELECT 1 FROM public.bible_versions v WHERE v.language_code = bible_languages.code AND v.status = 'published'));
--> statement-breakpoint
DO $$
DECLARE relation_name text;
BEGIN
  FOREACH relation_name IN ARRAY ARRAY['bible_books', 'bible_chapters', 'bible_verses'] LOOP
    EXECUTE format($policy$
      CREATE POLICY bible_published ON public.%I FOR SELECT TO harvest_app USING (
        EXISTS (SELECT 1 FROM public.bible_versions v WHERE v.code = %I.version_code AND v.status = 'published')
      )
    $policy$, relation_name, relation_name);
  END LOOP;
END $$;
