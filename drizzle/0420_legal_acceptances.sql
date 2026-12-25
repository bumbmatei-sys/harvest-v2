CREATE TABLE "legal_acceptances" (
	"user_id" text NOT NULL,
	"document" text NOT NULL,
	"version" text NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "legal_acceptances_user_id_document_version_pk" PRIMARY KEY("user_id","document","version"),
	CONSTRAINT "legal_acceptance_document" CHECK ("legal_acceptances"."document" in ('terms','privacy','guidelines'))
);
--> statement-breakpoint
ALTER TABLE "legal_acceptances" ADD CONSTRAINT "legal_acceptances_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- U13-09: who agreed to which version, and when. A person adds and reads only their own rows; the time is the database's; the app cannot change or
-- remove one. They go with the account (the account record is kept only while the account exists) and are part of "Download my data". Number provisional.
ALTER TABLE public.legal_acceptances ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.legal_acceptances FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.legal_acceptances FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT ON public.legal_acceptances TO harvest_app;--> statement-breakpoint
GRANT INSERT (user_id, document, version) ON public.legal_acceptances TO harvest_app;--> statement-breakpoint
CREATE POLICY legal_acceptances_read ON public.legal_acceptances FOR SELECT TO harvest_app
  USING (user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY legal_acceptances_agree ON public.legal_acceptances FOR INSERT TO harvest_app
  WITH CHECK (user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
SELECT public.account_guard_table('public.legal_acceptances', 'user_id');--> statement-breakpoint
DO $$ DECLARE definition text; patched text;
  live text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$;
BEGIN
  EXECUTE format($p$CREATE POLICY account_erase_user_id ON public.legal_acceptances TO %I USING (user_id = nullif(current_setting('app.user_id', true), '') AND %s)$p$, current_user, live);
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.legal_acceptances FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND user_id = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, $a$SELECT 'personalPins',$a$, $s$SELECT 'legalAcceptances', coalesce(jsonb_agg(to_jsonb(l) - 'user_id' ORDER BY l.accepted_at, l.document), '[]') FROM public.legal_acceptances l WHERE l.user_id = actor
    UNION ALL SELECT 'personalPins',$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing legal acceptance export anchor'; END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $s$DELETE FROM public.legal_acceptances WHERE user_id = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing legal acceptance deletion anchor'; END IF;
  EXECUTE patched;
END $$;
