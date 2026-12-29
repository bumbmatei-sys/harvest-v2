-- Wave 3 Track A: persistent hashed recipient opt-out list for Auto-DM (STOP keywords).
-- Stores only HMAC-SHA256 recipient hashes scoped per (tenant_id, connection_id, recipient_hash); never raw handles or PII.
CREATE TABLE "social_auto_dm_opt_outs" (
	"tenant_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"recipient_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_auto_dm_opt_outs_pk" PRIMARY KEY("tenant_id","connection_id","recipient_hash"),
	CONSTRAINT "social_auto_dm_opt_outs_connection_fk" FOREIGN KEY ("tenant_id","connection_id") REFERENCES "public"."social_connections"("tenant_id","id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "social_auto_dm_opt_out_hash_shape" CHECK ("social_auto_dm_opt_outs"."recipient_hash" ~ '^[0-9a-f]{64}$')
);--> statement-breakpoint
ALTER TABLE public.social_auto_dm_opt_outs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.social_auto_dm_opt_outs FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY social_auto_dm_opt_outs_admin ON public.social_auto_dm_opt_outs FOR SELECT TO harvest_app
  USING (public.social_inbox_can(tenant_id, 'social:auto_dm'));--> statement-breakpoint
DO $$ BEGIN
  EXECUTE format(
    'CREATE POLICY auto_dm_worker ON public.social_auto_dm_opt_outs TO %I USING (current_setting(''app.social_auto_dm_worker'', true) = ''on'')',
    current_user
  );
END $$;--> statement-breakpoint
REVOKE ALL ON TABLE public.social_auto_dm_opt_outs FROM PUBLIC;--> statement-breakpoint
GRANT SELECT ON public.social_auto_dm_opt_outs TO harvest_app;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.social_auto_dm_opt_out(p_tenant uuid, p_connection uuid, p_recipient_hash text)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF p_tenant IS NULL OR p_connection IS NULL OR p_recipient_hash IS NULL OR p_recipient_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid auto-dm opt-out';
  END IF;
  PERFORM pg_catalog.set_config(n, '', true) FROM pg_catalog.unnest(ARRAY[
    'app.catalog_tenant','app.social_media_tenant','app.social_upload_cleanup',
    'app.nl_send_tenant','app.nl_send_worker','app.nl_send_insight','app.community_definer_tenant',
    'app.events_tenant','app.crm_forms_tenant','app.campaign_budget_tenant','app.campaign_invite_tenant',
    'app.access_tenant'
  ]) AS n;
  PERFORM set_config('app.social_auto_dm_worker', 'on', true);
  -- Same per-connection lock as social_auto_dm_begin so STOP and send cannot race.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text || ':' || p_connection::text, 713));
  INSERT INTO public.social_auto_dm_opt_outs (tenant_id, connection_id, recipient_hash)
  VALUES (p_tenant, p_connection, p_recipient_hash)
  ON CONFLICT (tenant_id, connection_id, recipient_hash) DO NOTHING;
  RETURN FOUND;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.social_auto_dm_opt_out(uuid, uuid, text) FROM PUBLIC, harvest_app;--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname = 'harvest_worker') THEN
    GRANT EXECUTE ON FUNCTION public.social_auto_dm_opt_out(uuid, uuid, text) TO harvest_worker;
  END IF;
END $$;--> statement-breakpoint
-- Enforce opt-out inside social_auto_dm_begin under the same per-connection advisory lock.
-- Preserves all prior in-place patches (access_role, rolling 24h cutoff, crm_contact_restricted).
DO $$
DECLARE
  body text := pg_catalog.pg_get_functiondef('public.social_auto_dm_begin(uuid,uuid,uuid,text,text,timestamp with time zone,integer,text,text)'::regprocedure);
  anchor constant text := $a$  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text || ':' || j.connection_id::text,713));
  SELECT * INTO r FROM public.social_auto_dm_rules WHERE (tenant_id,id)=(p_tenant,j.rule_id) FOR SHARE;$a$;
BEGIN
  IF pg_catalog.length(body) - pg_catalog.length(pg_catalog.replace(body, anchor, '')) <> pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'social_auto_dm_begin opt-out anchor missing';
  END IF;
  body := pg_catalog.replace(body, anchor, $p$  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text || ':' || j.connection_id::text,713));
  IF EXISTS (
    SELECT 1 FROM public.social_auto_dm_opt_outs o
    WHERE o.tenant_id = p_tenant AND o.connection_id = j.connection_id AND o.recipient_hash = p_recipient
  ) THEN RETURN 'suppressed'; END IF;
  SELECT * INTO r FROM public.social_auto_dm_rules WHERE (tenant_id,id)=(p_tenant,j.rule_id) FOR SHARE;$p$);
  EXECUTE body;
END $$;
