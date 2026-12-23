-- Desktop and phone Home (founder, 22-23 Dec 2026): each person orders and hides the Home groups. Stored on their own Home row (0236), same owner-only rules.
ALTER TABLE "home_layouts" ADD COLUMN "group_order" text[];--> statement-breakpoint
ALTER TABLE "home_layouts" ADD COLUMN "hidden_groups" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "home_layouts" ADD CONSTRAINT "home_layout_group_order" CHECK ("home_layouts"."group_order" is null or ("home_layouts"."group_order" <@ ARRAY['favorites','myWork','activeProjects','recent','pinned']::text[] and cardinality("home_layouts"."group_order") <= 5));--> statement-breakpoint
ALTER TABLE "home_layouts" ADD CONSTRAINT "home_layout_hidden_groups" CHECK ("home_layouts"."hidden_groups" <@ ARRAY['favorites','myWork','activeProjects','recent','pinned']::text[] and cardinality("home_layouts"."hidden_groups") <= 5);--> statement-breakpoint
GRANT UPDATE (group_order, hidden_groups) ON public.home_layouts TO harvest_app;--> statement-breakpoint
-- Download my data: the Home choices saved since 0263 were not in it.
DO $$ DECLARE def text; patched text;
  export_old constant text := $a$'quickActions', h.quick_actions, $a$;
  export_new constant text := $s$'quickActions', h.quick_actions, 'favorites', h.favorites, 'collapsedGroups', h.collapsed_groups, 'groupOrder', h.group_order, 'hiddenGroups', h.hidden_groups, $s$;
BEGIN
  def := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(def, export_old, export_new);
  IF pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(export_new) - pg_catalog.length(export_old) THEN
    RAISE EXCEPTION 'account_export: expected one homeLayouts row builder';
  END IF;
  EXECUTE patched;
END $$;
--> statement-breakpoint
-- Pin to Home (founder, 23 Dec 2026) for a person, a project (campaign) or a form. Documents keep their own favourite. A row holds ids only: the title is
-- read live with the person's rights. It goes with the membership or the record (one foreign key per kind). Erasure renames a contact's id, so the
-- person key follows it, as the People stars do; the read leaves an erased person out.
CREATE TABLE "home_pins" (
	"tenant_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"person_id" uuid,
	"project_id" uuid,
	"form_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"record_id" uuid GENERATED ALWAYS AS (coalesce("person_id", "project_id", "form_id")) STORED NOT NULL,
	CONSTRAINT "home_pins_tenant_id_user_id_kind_record_id_pk" PRIMARY KEY("tenant_id","user_id","kind","record_id"),
	CONSTRAINT "home_pin_record" CHECK (num_nonnulls("home_pins"."person_id", "home_pins"."project_id", "home_pins"."form_id") = 1 and "home_pins"."kind" =
		case when "home_pins"."person_id" is not null then 'person' when "home_pins"."project_id" is not null then 'project' else 'form' end)
);
--> statement-breakpoint
ALTER TABLE "home_pins" ADD CONSTRAINT "home_pins_tenant_id_user_id_workspace_members_tenant_id_user_id_fk" FOREIGN KEY ("tenant_id","user_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_pins" ADD CONSTRAINT "home_pins_tenant_id_person_id_contacts_tenant_id_id_fk" FOREIGN KEY ("tenant_id","person_id") REFERENCES "public"."contacts"("tenant_id","id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "home_pins" ADD CONSTRAINT "home_pins_tenant_id_project_id_campaigns_tenant_id_id_fk" FOREIGN KEY ("tenant_id","project_id") REFERENCES "public"."campaigns"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_pins" ADD CONSTRAINT "home_pins_tenant_id_form_id_forms_tenant_id_id_fk" FOREIGN KEY ("tenant_id","form_id") REFERENCES "public"."forms"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "home_pins_person_idx" ON "home_pins" USING btree ("tenant_id","person_id");--> statement-breakpoint
ALTER TABLE public.home_pins ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.home_pins FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.home_pins FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.home_pins TO harvest_app;--> statement-breakpoint
CREATE POLICY home_pins_own ON public.home_pins TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND user_id = nullif(current_setting('app.user_id', true), ''))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
SELECT public.account_guard_table('public.home_pins', 'user_id');--> statement-breakpoint
-- In Download my data, and deleted with the account (the membership cascade would take them too).
DO $$ DECLARE definition text; patched text;
  live text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$;
BEGIN
  EXECUTE format($p$CREATE POLICY account_erase_user_id ON public.home_pins TO %I USING (user_id = nullif(current_setting('app.user_id', true), '') AND %s)$p$, current_user, live);
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.home_pins FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND user_id = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, $a$SELECT 'personalPins',$a$, $s$SELECT 'homePins', coalesce(jsonb_agg(jsonb_build_object('ministryId', h.tenant_id, 'kind', h.kind, 'recordId', h.record_id, 'createdAt', h.created_at)), '[]') FROM public.home_pins h WHERE h.user_id = actor
    UNION ALL SELECT 'personalPins',$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing home pins export anchor'; END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $s$DELETE FROM public.home_pins WHERE user_id = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing home pins deletion anchor'; END IF;
  EXECUTE patched;
END $$;
