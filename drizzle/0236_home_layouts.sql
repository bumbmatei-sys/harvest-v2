CREATE TABLE "home_layouts" (
	"tenant_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"block_order" text[] NOT NULL,
	"hidden_blocks" text[] NOT NULL,
	"quick_actions" text[] NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "home_layouts_tenant_id_user_id_pk" PRIMARY KEY("tenant_id","user_id"),
	CONSTRAINT "home_layout_blocks" CHECK ("home_layouts"."block_order" <@ ARRAY['communities','quick','figures','notifications','focus','recent']::text[] and cardinality("home_layouts"."block_order") = 6),
	CONSTRAINT "home_layout_hidden" CHECK ("home_layouts"."hidden_blocks" <@ ARRAY['communities','quick','figures','notifications','focus','recent']::text[] and cardinality("home_layouts"."hidden_blocks") <= 6),
	CONSTRAINT "home_layout_quick" CHECK ("home_layouts"."quick_actions" <@ ARRAY['task','document','upload','event','campaign','person','organization','pipeline','form','fundraiser','expense','socialPost','newsletter','automation','article','linkInBio','adCampaign','autoDm','course','digitalProduct','community']::text[] and cardinality("home_layouts"."quick_actions") <= 8)
);
--> statement-breakpoint
ALTER TABLE "home_layouts" ADD CONSTRAINT "home_layouts_tenant_id_user_id_workspace_members_tenant_id_user_id_fk" FOREIGN KEY ("tenant_id","user_id") REFERENCES "public"."workspace_members"("tenant_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Each person reads and writes only their own Home layout, in the ministry of the transaction, while they are a member there. Reset deletes the row.
ALTER TABLE public.home_layouts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.home_layouts FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.home_layouts FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.home_layouts TO harvest_app;--> statement-breakpoint
GRANT UPDATE (block_order, hidden_blocks, quick_actions, updated_at) ON public.home_layouts TO harvest_app;--> statement-breakpoint
CREATE POLICY home_layouts_own ON public.home_layouts TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND user_id = nullif(current_setting('app.user_id', true), ''))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
-- Download my data (0232 pattern): the caller's own layouts in every ministry. Account deletion needs no patch: the row cascades with the membership.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.home_layouts FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND user_id = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
END $$;--> statement-breakpoint
DO $$ DECLARE def text; patched text;
  export_anchor constant text := $a$  LOOP
    IF pg_catalog.jsonb_array_length(section) > cap$a$;
  export_new constant text := $s$    UNION ALL
    SELECT 'homeLayouts', coalesce(jsonb_agg(x ORDER BY tenant_id), '[]') FROM (
      SELECT h.tenant_id, jsonb_build_object('ministryId', h.tenant_id, 'blockOrder', h.block_order, 'hiddenBlocks', h.hidden_blocks,
        'quickActions', h.quick_actions, 'updatedAt', h.updated_at) x
      FROM public.home_layouts h WHERE h.user_id = actor ORDER BY h.tenant_id LIMIT cap + 1) q
$s$;
BEGIN
  def := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(def, export_anchor, export_new || export_anchor);
  IF pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(export_new) THEN
    RAISE EXCEPTION 'account_export: expected one section insertion point';
  END IF;
  EXECUTE patched;
END $$;
