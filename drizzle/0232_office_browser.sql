CREATE TABLE "office_bookmarks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "office_bookmark_title" CHECK (length(btrim("office_bookmarks"."title")) between 1 and 120 and length("office_bookmarks"."title") <= 120),
	CONSTRAINT "office_bookmark_url" CHECK (length("office_bookmarks"."url") <= 2048 and "office_bookmarks"."url" ~* '^https?://[^/?#[:space:]]+'),
	CONSTRAINT "office_bookmark_position" CHECK ("office_bookmarks"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "office_browser_settings" (
	"tenant_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"notice_dismissed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "office_browser_settings_tenant_id_user_id_pk" PRIMARY KEY("tenant_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "office_bookmarks" ADD CONSTRAINT "office_bookmarks_tenant_id_user_id_workspace_members_tenant_id_user_id_fk" FOREIGN KEY ("tenant_id","user_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "office_browser_settings" ADD CONSTRAINT "office_browser_settings_tenant_id_user_id_workspace_members_tenant_id_user_id_fk" FOREIGN KEY ("tenant_id","user_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "office_bookmarks_owner_idx" ON "office_bookmarks" USING btree ("tenant_id","user_id","position");--> statement-breakpoint
-- Office browser: each person reads and writes only their own bookmarks and notice row, in the ministry of the transaction.
ALTER TABLE public.office_bookmarks ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.office_bookmarks FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.office_bookmarks FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.office_bookmarks TO harvest_app;--> statement-breakpoint
GRANT UPDATE (title, position) ON public.office_bookmarks TO harvest_app;--> statement-breakpoint
CREATE POLICY office_bookmarks_own ON public.office_bookmarks TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND user_id = nullif(current_setting('app.user_id', true), ''))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
ALTER TABLE public.office_browser_settings ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.office_browser_settings FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.office_browser_settings FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT ON public.office_browser_settings TO harvest_app;--> statement-breakpoint
GRANT UPDATE (notice_dismissed_at) ON public.office_browser_settings TO harvest_app;--> statement-breakpoint
CREATE POLICY office_browser_settings_own ON public.office_browser_settings TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND user_id = nullif(current_setting('app.user_id', true), ''))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
-- At most 200 bookmarks per person and ministry, also under concurrent inserts: the insert waits on a per-person transaction lock, then counts.
-- The count runs as the inserting role, so row security limits it to that person's own rows. The service checks first and answers with a message.
CREATE FUNCTION public.office_bookmarks_limit() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('office_bookmarks:' || NEW.tenant_id::text || ':' || NEW.user_id, 0));
  IF (SELECT count(*) FROM public.office_bookmarks WHERE tenant_id = NEW.tenant_id AND user_id = NEW.user_id) >= 200 THEN
    RAISE EXCEPTION 'office bookmark limit reached' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.office_bookmarks_limit() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER office_bookmarks_limit BEFORE INSERT ON public.office_bookmarks
  FOR EACH ROW EXECUTE FUNCTION public.office_bookmarks_limit();
--> statement-breakpoint
-- Download my data (0134 pattern, as discover_saves in 0190): the caller's own bookmarks and notice rows in every ministry. Account deletion needs no
-- patch: both tables cascade with the membership rows account_delete removes.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.office_bookmarks FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND user_id = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.office_browser_settings FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND user_id = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
END $$;--> statement-breakpoint
DO $$ DECLARE def text; patched text;
  export_anchor constant text := $a$  LOOP
    IF pg_catalog.jsonb_array_length(section) > cap$a$;
  export_new constant text := $s$    UNION ALL
    SELECT 'officeBookmarks', coalesce(jsonb_agg(x ORDER BY tenant_id, position, created_at, id), '[]') FROM (
      SELECT b.tenant_id, b.position, b.created_at, b.id, jsonb_build_object('ministryId', b.tenant_id, 'title', b.title, 'url', b.url, 'position', b.position,
        'createdAt', b.created_at) x
      FROM public.office_bookmarks b WHERE b.user_id = actor ORDER BY b.tenant_id, b.position, b.created_at, b.id LIMIT cap + 1) q
    UNION ALL
    SELECT 'officeBrowserSettings', coalesce(jsonb_agg(x ORDER BY tenant_id), '[]') FROM (
      SELECT s.tenant_id, jsonb_build_object('ministryId', s.tenant_id, 'noticeDismissedAt', s.notice_dismissed_at) x
      FROM public.office_browser_settings s WHERE s.user_id = actor ORDER BY s.tenant_id LIMIT cap + 1) q
$s$;
BEGIN
  def := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(def, export_anchor, export_new || export_anchor);
  IF pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(export_new) THEN
    RAISE EXCEPTION 'account_export: expected one section insertion point';
  END IF;
  EXECUTE patched;
END $$;
