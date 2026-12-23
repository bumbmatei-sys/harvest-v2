-- Service planning (U03-15, founder approval 23 Dec 2026). A service has an order of parts (times are computed from the start and the minutes, never
-- stored), saved orders for reuse, and, for the team, the existing volunteer shifts (volunteer_slots.service_id) and answers (confirmed_at). No
-- second list of volunteers. Planning is for whoever manages volunteers today (owners and admins); volunteers read a shared copy (next part).
CREATE TABLE "services" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"arrive_minutes" integer DEFAULT 45,
	"event_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"shared_at" timestamp with time zone,
	"shared_version" integer,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "services_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "service_details" CHECK (length(btrim("services"."title")) between 1 and 120 and ("services"."arrive_minutes" is null or "services"."arrive_minutes" between 0 and 600) and "services"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "service_parts" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"service_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"minutes" integer NOT NULL,
	"who" text DEFAULT '' NOT NULL,
	"role_id" uuid,
	"song_key" text,
	"note" text DEFAULT '' NOT NULL,
	"note_shared" boolean DEFAULT false NOT NULL,
	-- A file on a part keeps its own permission; "Team can see this" is on for a file unless switched off.
	"file_id" uuid,
	"file_shared" boolean DEFAULT true NOT NULL,
	CONSTRAINT "service_parts_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "service_part_kind" CHECK ("service_parts"."kind" in ('song','reading','message','prayer','other')),
	CONSTRAINT "service_part_details" CHECK (length(btrim("service_parts"."title")) between 1 and 120 and "service_parts"."minutes" between 0 and 600 and length("service_parts"."who") <= 120 and ("service_parts"."song_key" is null or length("service_parts"."song_key") between 1 and 8) and length("service_parts"."note") <= 2000 and "service_parts"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "service_orders" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"parts" jsonb NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_orders_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "service_order_details" CHECK (length(btrim("service_orders"."name")) between 1 and 120 and jsonb_typeof("service_orders"."parts") = 'array' and jsonb_array_length("service_orders"."parts") <= 100 and octet_length("service_orders"."parts"::text) <= 300000)
);
--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_tenant_id_event_id_events_tenant_id_id_fk" FOREIGN KEY ("tenant_id","event_id") REFERENCES "public"."events"("tenant_id","id") ON DELETE SET NULL ("event_id");--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_parts" ADD CONSTRAINT "service_parts_tenant_id_service_id_services_tenant_id_id_fk" FOREIGN KEY ("tenant_id","service_id") REFERENCES "public"."services"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_parts" ADD CONSTRAINT "service_parts_tenant_id_role_id_volunteer_roles_tenant_id_id_fk" FOREIGN KEY ("tenant_id","role_id") REFERENCES "public"."volunteer_roles"("tenant_id","id") ON DELETE SET NULL ("role_id");--> statement-breakpoint
ALTER TABLE "service_orders" ADD CONSTRAINT "service_orders_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_orders" ADD CONSTRAINT "service_orders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_parts" ADD CONSTRAINT "service_parts_tenant_id_file_id_files_tenant_id_id_fk" FOREIGN KEY ("tenant_id","file_id") REFERENCES "public"."files"("tenant_id","id") ON DELETE SET NULL ("file_id");--> statement-breakpoint
CREATE INDEX "services_starts" ON "services" USING btree ("tenant_id","starts_at","id");--> statement-breakpoint
CREATE INDEX "service_parts_order" ON "service_parts" USING btree ("tenant_id","service_id","position");--> statement-breakpoint
CREATE INDEX "service_orders_name" ON "service_orders" USING btree ("tenant_id","name");--> statement-breakpoint
ALTER TABLE "volunteer_slots" ADD COLUMN "service_id" uuid;--> statement-breakpoint
ALTER TABLE "volunteer_slots" ADD CONSTRAINT "volunteer_slots_tenant_id_service_id_services_tenant_id_id_fk" FOREIGN KEY ("tenant_id","service_id") REFERENCES "public"."services"("tenant_id","id") ON DELETE SET NULL ("service_id");--> statement-breakpoint
-- A shift belongs to an event or to a service, not both.
ALTER TABLE "volunteer_slots" ADD CONSTRAINT "volunteer_slot_one_parent" CHECK (num_nonnulls("event_id","service_id") <= 1);--> statement-breakpoint
CREATE INDEX "volunteer_slot_service" ON "volunteer_slots" USING btree ("tenant_id","service_id") WHERE "volunteer_slots"."service_id" is not null;--> statement-breakpoint
ALTER TABLE "volunteer_assignments" ADD COLUMN "confirmed_at" timestamp with time zone;--> statement-breakpoint
DO $$
DECLARE tbl text; staff constant text := 'public.volunteer_role(tenant_id) IN (''owner'',''admin'')';
  definition text; patched text;
  live constant text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['services','service_parts','service_orders'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, harvest_app', tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO harvest_app', tbl);
    EXECUTE format('CREATE POLICY service_planners ON public.%I TO harvest_app USING (%s) WITH CHECK (%s)', tbl, staff, staff);
  END LOOP;
  -- The maker's id leaves with their account (the service and the saved order stay) and is part of Download my data.
  FOREACH tbl IN ARRAY ARRAY['services','service_orders'] LOOP
    -- The emptied row must still be visible to the update that empties it, so NULL is in the rule too, only while the erasure runs.
    EXECUTE format($p$CREATE POLICY account_erase_created_by ON public.%I TO %I USING ((created_by IS NULL OR created_by = nullif(current_setting('app.user_id', true), '')) AND %s) WITH CHECK (created_by IS NULL)$p$, tbl, current_user, live);
    EXECUTE format($p$CREATE POLICY export_personal_entry ON public.%I FOR SELECT TO %I
      USING (current_setting('app.account_export', true) = 'on' AND created_by = nullif(current_setting('app.user_id', true), ''))$p$, tbl, current_user);
  END LOOP;
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, $a$SELECT 'personalPins',$a$, $s$SELECT 'servicesPlanned', coalesce(jsonb_agg(jsonb_build_object('ministryId', s.tenant_id, 'title', s.title, 'startsAt', s.starts_at)), '[]') FROM public.services s WHERE s.created_by = actor
    UNION ALL SELECT 'serviceOrders', coalesce(jsonb_agg(jsonb_build_object('ministryId', o.tenant_id, 'name', o.name, 'createdAt', o.created_at)), '[]') FROM public.service_orders o WHERE o.created_by = actor
    UNION ALL SELECT 'personalPins',$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing service export anchor'; END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $s$UPDATE public.services SET created_by = NULL WHERE created_by = actor;
  UPDATE public.service_orders SET created_by = NULL WHERE created_by = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing service deletion anchor'; END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
SELECT public.account_guard_table('public.services', 'created_by');--> statement-breakpoint
SELECT public.account_guard_table('public.service_orders', 'created_by');
