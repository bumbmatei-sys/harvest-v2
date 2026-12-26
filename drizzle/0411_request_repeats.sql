CREATE TABLE "request_repeats" (
	"tenant_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"key" uuid NOT NULL,
	"kind" text NOT NULL,
	"fingerprint" text NOT NULL,
	"result_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_repeats_tenant_id_user_id_key_pk" PRIMARY KEY("tenant_id","user_id","key"),
	CONSTRAINT "request_repeats_words" CHECK (length("request_repeats"."kind") between 1 and 60 and length("request_repeats"."fingerprint") = 64)
);
--> statement-breakpoint
ALTER TABLE "request_repeats" ADD CONSTRAINT "request_repeats_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_repeats" ADD CONSTRAINT "request_repeats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "request_repeats_age_idx" ON "request_repeats" USING btree ("created_at");--> statement-breakpoint
-- One-time keys of forms already saved (number provisional). A person reads, adds and completes only their own rows, so no one can read what another's key
-- made. Where a ministry is in scope the row must be that ministry's; a community member has none in scope, and need not be given one for this. Nothing of what was typed is kept. Rows older than a day are cleared by whoever saves next.
ALTER TABLE public.request_repeats ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.request_repeats FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.request_repeats FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT ON public.request_repeats TO harvest_app;--> statement-breakpoint
GRANT INSERT (tenant_id, user_id, key, kind, fingerprint) ON public.request_repeats TO harvest_app;--> statement-breakpoint
GRANT UPDATE (result_id) ON public.request_repeats TO harvest_app;--> statement-breakpoint
CREATE POLICY request_repeats_own ON public.request_repeats TO harvest_app
  USING (user_id = nullif(current_setting('app.user_id', true), '') AND tenant_id = coalesce(nullif(current_setting('app.tenant_id', true), '')::uuid, tenant_id))
  WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '') AND tenant_id = coalesce(nullif(current_setting('app.tenant_id', true), '')::uuid, tenant_id));--> statement-breakpoint
CREATE FUNCTION public.request_repeats_clear() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  -- A limited batch, passing over rows another save is clearing: no save ever waits for the cleaning.
  DELETE FROM public.request_repeats WHERE (tenant_id, user_id, key) IN (SELECT tenant_id, user_id, key FROM public.request_repeats
    WHERE created_at < pg_catalog.now() - interval '1 day' ORDER BY created_at LIMIT 500 FOR UPDATE SKIP LOCKED)
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.request_repeats_clear() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.request_repeats_clear() TO harvest_app;--> statement-breakpoint
SELECT public.account_guard_table('public.request_repeats', 'user_id');--> statement-breakpoint
DO $$ DECLARE definition text; patched text;
BEGIN
  -- The clearing function and account deletion run as the owner, who must see the rows past row security: the old ones, and the person's own of
  -- any age (without the second half, deleting an account would silently leave the last day's keys).
  EXECUTE format('CREATE POLICY request_repeats_clearing ON public.request_repeats TO %I USING (created_at < pg_catalog.now() - interval ''1 day''
    OR user_id = nullif(current_setting(''app.user_id'', true), ''''))', current_user);
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $s$DELETE FROM public.request_repeats WHERE user_id = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing request repeats deletion anchor'; END IF;
  EXECUTE patched;
END $$;
