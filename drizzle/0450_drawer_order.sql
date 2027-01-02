-- The phone drawer's Edit (founder, 30 Dec 2026): a person's own order of the ministry tiles, on their own Home row (0236), same owner-only rules.
ALTER TABLE "home_layouts" ADD COLUMN "app_order" text[];--> statement-breakpoint
ALTER TABLE "home_layouts" ADD CONSTRAINT "home_layout_app_order" CHECK ("home_layouts"."app_order" is null or ("home_layouts"."app_order" <@ ARRAY['workspace','finances','social','newsletter','forms','products','events','docs','files','public','reports','browser']::text[] and cardinality("home_layouts"."app_order") <= 12));--> statement-breakpoint
GRANT UPDATE (app_order) ON public.home_layouts TO harvest_app;--> statement-breakpoint
-- Download my data: the order is the person's own choice and belongs in it.
DO $$ DECLARE def text; patched text;
  export_old constant text := $a$'hiddenGroups', h.hidden_groups, $a$;
  export_new constant text := $s$'hiddenGroups', h.hidden_groups, 'appOrder', h.app_order, $s$;
BEGIN
  def := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(def, export_old, export_new);
  IF pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(export_new) - pg_catalog.length(export_old) THEN
    RAISE EXCEPTION 'account_export: expected one homeLayouts row builder';
  END IF;
  EXECUTE patched;
END $$;
