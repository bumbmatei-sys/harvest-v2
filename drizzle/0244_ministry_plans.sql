-- Ministry plan (docs/prd/freemium-pricing-business-model.md, PR #589). A ministry without a row is on the Free plan; the backfill below gives every
-- existing ministry an explicit Free row. No payment, provider or activation data is stored here; the staff override is set by operators only.
CREATE TABLE "ministry_plans" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"plan" text DEFAULT 'free' NOT NULL,
	"staff_override" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ministry_plan_value" CHECK ("ministry_plans"."plan" in ('free', 'starter', 'pro', 'organization')),
	CONSTRAINT "ministry_plan_override" CHECK ("ministry_plans"."staff_override" is null or "ministry_plans"."staff_override" in ('all_features'))
);
--> statement-breakpoint
CREATE TABLE "ministry_plan_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"from_plan" text NOT NULL,
	"to_plan" text NOT NULL,
	"actor_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ministry_plan_change_from" CHECK ("ministry_plan_changes"."from_plan" in ('free', 'starter', 'pro', 'organization')),
	CONSTRAINT "ministry_plan_change_to" CHECK ("ministry_plan_changes"."to_plan" in ('free', 'starter', 'pro', 'organization'))
);
--> statement-breakpoint
ALTER TABLE "ministry_plans" ADD CONSTRAINT "ministry_plans_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ministry_plan_changes" ADD CONSTRAINT "ministry_plan_changes_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ministry_plan_changes" ADD CONSTRAINT "ministry_plan_changes_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ministry_plan_changes_tenant_idx" ON "ministry_plan_changes" USING btree ("tenant_id","created_at");
--> statement-breakpoint
INSERT INTO "ministry_plans" ("tenant_id", "plan") SELECT "tenant_id", 'free' FROM "workspaces" ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Row-level security follows the tenant pattern: a member reads their ministry's plan; only an owner of that ministry writes it.
-- The owner test reads workspace_members under that member's own tenant policy, so it cannot reach another ministry.
ALTER TABLE public.ministry_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ministry_plans FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.ministry_plans FROM PUBLIC, harvest_app;
GRANT SELECT, INSERT, UPDATE ON public.ministry_plans TO harvest_app;
CREATE POLICY ministry_plans_read ON public.ministry_plans FOR SELECT TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY ministry_plans_owner_write ON public.ministry_plans FOR ALL TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND EXISTS (
    SELECT FROM public.workspace_members m WHERE m.tenant_id = ministry_plans.tenant_id
      AND m.user_id = nullif(current_setting('app.user_id', true), '') AND public.access_role(m.tenant_id, m.user_id, 'plan', m.role_id) = 'owner'))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND EXISTS (
    SELECT FROM public.workspace_members m WHERE m.tenant_id = ministry_plans.tenant_id
      AND m.user_id = nullif(current_setting('app.user_id', true), '') AND public.access_role(m.tenant_id, m.user_id, 'plan', m.role_id) = 'owner'));
--> statement-breakpoint
ALTER TABLE public.ministry_plan_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ministry_plan_changes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.ministry_plan_changes FROM PUBLIC, harvest_app;
-- Append-only for the application: no update, delete or truncate grant.
GRANT SELECT, INSERT ON public.ministry_plan_changes TO harvest_app;
CREATE POLICY ministry_plan_changes_read ON public.ministry_plan_changes FOR SELECT TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY ministry_plan_changes_owner_insert ON public.ministry_plan_changes FOR INSERT TO harvest_app
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND actor_id = nullif(current_setting('app.user_id', true), '')
    AND EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = ministry_plan_changes.tenant_id
      AND m.user_id = nullif(current_setting('app.user_id', true), '') AND public.access_role(m.tenant_id, m.user_id, 'plan', m.role_id) = 'owner'));
--> statement-breakpoint
-- Usage counts (src/server/plans.ts). A member's own row visibility can hide records from a count made as that member, so the counts run in definers
-- that read each metered table through one owner read policy. The policy applies only while a definer has set app.ministry_plan_count (transaction
-- local, restored before the definer returns) for the signed-in ministry (app.tenant_id). Other definers owned by the same role see nothing new.
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['workspace_members', 'contacts', 'campaigns', 'crm_tasks', 'communities', 'community_memberships', 'catalog_items',
    'crm_form_addresses', 'forms', 'campaign_response_links', 'fundraising_campaigns', 'files', 'social_connections', 'newsletter_automations',
    'events', 'newsletter_deliveries'] LOOP
    EXECUTE format($p$CREATE POLICY ministry_plan_count_read ON public.%I FOR SELECT TO %I
      USING (current_setting('app.ministry_plan_count', true) = 'on' AND tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$p$, tbl, current_user);
  END LOOP;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.ministry_plan_count(p_tenant uuid, p_meter text) RETURNS bigint
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE n bigint;
DECLARE prior text := coalesce(current_setting('app.ministry_plan_count', true), '');
BEGIN
  IF p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid THEN
    RAISE insufficient_privilege USING MESSAGE = 'Ministry usage is counted for the signed-in ministry only.';
  END IF;
  PERFORM set_config('app.ministry_plan_count', 'on', true);
  IF p_meter = 'seats' THEN
    SELECT count(*) INTO n FROM public.workspace_members WHERE tenant_id = p_tenant
      AND public.access_role(tenant_id, user_id, 'plan', role_id) IN ('owner', 'admin');
  ELSIF p_meter = 'contacts' THEN
    SELECT count(*) INTO n FROM public.contacts WHERE tenant_id = p_tenant AND erased_at IS NULL;
  ELSIF p_meter = 'activeProjects' THEN
    SELECT count(*) INTO n FROM public.campaigns WHERE tenant_id = p_tenant AND status = 'active' AND archived_at IS NULL;
  ELSIF p_meter = 'tasks' THEN
    SELECT count(*) INTO n FROM public.crm_tasks WHERE tenant_id = p_tenant AND archived_at IS NULL;
  ELSIF p_meter = 'communities' THEN
    SELECT count(*) INTO n FROM public.communities WHERE tenant_id = p_tenant AND status <> 'archived';
  ELSIF p_meter = 'communityMembers' THEN
    SELECT count(DISTINCT user_id) INTO n FROM public.community_memberships WHERE tenant_id = p_tenant AND status = 'active';
  ELSIF p_meter = 'courses' THEN
    SELECT count(*) INTO n FROM public.catalog_items WHERE tenant_id = p_tenant AND kind = 'course' AND state <> 'archived';
  ELSIF p_meter = 'digitalProducts' THEN
    SELECT count(*) INTO n FROM public.catalog_items WHERE tenant_id = p_tenant AND kind = 'download' AND state <> 'archived';
  ELSIF p_meter = 'activeEvents' THEN
    SELECT count(*) INTO n FROM public.events WHERE tenant_id = p_tenant AND status = 'published';
  ELSIF p_meter = 'activeForms' THEN
    SELECT count(*) INTO n FROM public.crm_form_addresses a JOIN public.forms f ON (f.tenant_id, f.id) = (a.tenant_id, a.form_id)
      WHERE a.tenant_id = p_tenant AND a.version_id IS NOT NULL AND f.archived_at IS NULL;
  ELSIF p_meter = 'qrCodes' THEN
    SELECT count(*) INTO n FROM public.campaign_response_links WHERE tenant_id = p_tenant AND status = 'published';
  ELSIF p_meter = 'activeFundraisers' THEN
    SELECT count(*) INTO n FROM public.fundraising_campaigns WHERE tenant_id = p_tenant AND status = 'published';
  ELSIF p_meter = 'storageBytes' THEN
    SELECT coalesce(sum(size), 0) INTO n FROM public.files WHERE tenant_id = p_tenant;
  ELSIF p_meter = 'socialAccounts' THEN
    SELECT count(*) INTO n FROM public.social_connections WHERE tenant_id = p_tenant AND status = 'active'
      AND platform NOT IN ('wordpress', 'shopify', 'wix', 'webflow');
  ELSIF p_meter = 'newsletterSends' THEN
    SELECT count(*) INTO n FROM public.newsletter_deliveries WHERE tenant_id = p_tenant AND state <> 'skipped'
      AND selected_at >= date_trunc('month', now() AT TIME ZONE 'utc') AT TIME ZONE 'utc';
  ELSIF p_meter = 'automations' THEN
    SELECT count(*) INTO n FROM public.newsletter_automations WHERE tenant_id = p_tenant AND state = 'active';
  ELSE
    RAISE invalid_parameter_value USING MESSAGE = 'Unknown ministry plan meter.';
  END IF;
  PERFORM set_config('app.ministry_plan_count', prior, true);
  RETURN coalesce(n, 0);
END $$;
REVOKE ALL ON FUNCTION public.ministry_plan_count(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ministry_plan_count(uuid, text) TO harvest_app;
--> statement-breakpoint
-- The event's status for the publish capacity check (src/server/events.ts). Null for another ministry or an unknown event, so the caller's existing
-- not-found answer stays the same. The app role cannot read events directly; this definer reads only the signed-in ministry's row.
CREATE FUNCTION public.ministry_plan_event_status(p_tenant uuid, p_event uuid) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE status text;
DECLARE prior text := coalesce(current_setting('app.ministry_plan_count', true), '');
BEGIN
  IF p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid THEN RETURN NULL; END IF;
  PERFORM set_config('app.ministry_plan_count', 'on', true);
  SELECT e.status INTO status FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_event;
  PERFORM set_config('app.ministry_plan_count', prior, true);
  RETURN status;
END $$;
REVOKE ALL ON FUNCTION public.ministry_plan_event_status(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ministry_plan_event_status(uuid, uuid) TO harvest_app;
--> statement-breakpoint
-- The flag is cleared with the other definer flags when a definer changes scope (blog_scope_clear, account_self_reset, community_definer_reset),
-- as 0231 did for campaign_list_progress. The anchor must match exactly once in each definition.
DO $$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.campaign_list_progress') || ',';
  addition constant text := quote_literal('app.ministry_plan_count') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_get_functiondef(signature::regprocedure);
    IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN
      RAISE EXCEPTION 'expected one scope anchor in %', signature;
    END IF;
    EXECUTE replace(definition, anchor, anchor || addition);
  END LOOP;
END $$;
