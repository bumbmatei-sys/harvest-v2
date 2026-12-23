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
