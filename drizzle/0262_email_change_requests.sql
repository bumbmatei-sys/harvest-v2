CREATE TABLE "email_change_requests" (
	"user_id" text PRIMARY KEY NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "email_change_request_hash" CHECK ("email_change_requests"."code_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "email_change_request_attempts" CHECK ("email_change_requests"."attempts" between 0 and 10)
);
--> statement-breakpoint
ALTER TABLE "email_change_requests" ADD CONSTRAINT "email_change_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE public.email_change_requests ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.email_change_requests FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.email_change_requests FROM PUBLIC, harvest_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_change_requests TO harvest_app;
--> statement-breakpoint
CREATE POLICY email_change_requests_owner ON public.email_change_requests TO harvest_app
  USING (user_id = nullif(current_setting('app.user_id', true), ''))
  WITH CHECK (user_id = nullif(current_setting('app.user_id', true), ''));
--> statement-breakpoint
-- Changing the sign-in address is an account action with no ministry: it joins sign-in as the only audit rows the app role may write without a tenant.
ALTER POLICY audit_insert ON public.audit_logs WITH CHECK (
  actor_id = nullif(current_setting('app.user_id', true), '') AND
  ((tenant_id IS NOT NULL AND tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
   OR (tenant_id IS NULL AND action IN ('auth.sign_in', 'account.email_change')))
);
