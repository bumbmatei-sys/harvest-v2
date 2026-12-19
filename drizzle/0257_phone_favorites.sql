ALTER TABLE "home_layouts" ADD COLUMN "favorites" text[];--> statement-breakpoint
ALTER TABLE "home_layouts" ADD COLUMN "collapsed_groups" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "home_layouts" ADD CONSTRAINT "home_layout_favorites" CHECK ("home_layouts"."favorites" is null or ("home_layouts"."favorites" <@ ARRAY['people','projects','tasks','calendar','finance','giving','social','newsletter','forms','communities','courses','store','events','docs','files','website','reports']::text[] and cardinality("home_layouts"."favorites") <= 17));--> statement-breakpoint
ALTER TABLE "home_layouts" ADD CONSTRAINT "home_layout_collapsed" CHECK ("home_layouts"."collapsed_groups" <@ ARRAY['favorites','myWork','activeProjects','recent','pinned']::text[] and cardinality("home_layouts"."collapsed_groups") <= 5);--> statement-breakpoint
-- The app grid and the Home editor save their own parts: the app role may update the new columns (0236 granted the others by name).
GRANT UPDATE (favorites, collapsed_groups) ON public.home_layouts TO harvest_app;
