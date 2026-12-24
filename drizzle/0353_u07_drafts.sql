ALTER TABLE "linked_drafts" DROP CONSTRAINT "linked_drafts_kinds";--> statement-breakpoint
ALTER TABLE "linked_drafts" ADD CONSTRAINT "linked_drafts_kinds" CHECK ("linked_drafts"."source_kind" in ('article','event','doc','project') and "linked_drafts"."target_kind" in ('social','newsletter','lesson','article','workbook','report')
    and "linked_drafts"."source_hash" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
ALTER TABLE "catalog_items" ADD COLUMN "next_item_id" uuid;--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_item_next_fk" FOREIGN KEY ("tenant_id","next_item_id") REFERENCES "public"."catalog_items"("tenant_id","id") ON DELETE SET NULL ("next_item_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_item_next" CHECK ("catalog_items"."next_item_id" is null or ("catalog_items"."kind" = 'course' and "catalog_items"."next_item_id" <> "catalog_items"."id"));--> statement-breakpoint
-- U07-04: the course offered after a finished one, by the address of the finished one. Only a published course that has its own page is named; a hidden
-- one, and one kept for a community, are not. Reads through the resolver's own scope settings, as the public page does.
CREATE FUNCTION public.catalog_next_course(p_slug text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE found_tenant uuid; next_id uuid; result jsonb;
BEGIN
  PERFORM set_config('app.catalog_slug', p_slug, true);
  SELECT i.tenant_id, i.next_item_id INTO found_tenant, next_id FROM public.catalog_items i WHERE i.slug = p_slug AND i.state = 'published' AND i.kind = 'course';
  PERFORM set_config('app.catalog_slug', '', true);
  IF next_id IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.catalog_tenant', found_tenant::text, true);
  SELECT jsonb_build_object('slug', i.slug, 'title', i.title) INTO result FROM public.catalog_items i
    WHERE i.tenant_id = found_tenant AND i.id = next_id AND i.kind = 'course' AND i.state = 'published' AND i.visibility IN ('public', 'listed', 'unlisted');
  PERFORM set_config('app.catalog_tenant', '', true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_next_course(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_next_course(text) TO harvest_app;--> statement-breakpoint
ALTER TABLE "campaign_reports" ADD COLUMN "evidence" uuid[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "campaign_reports" ADD CONSTRAINT "campaign_report_evidence" CHECK (cardinality("campaign_reports"."evidence") <= 20);--> statement-breakpoint
GRANT UPDATE (evidence) ON public.campaign_reports TO harvest_app;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD COLUMN "partner" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "campaign_link_partner" CHECK (not "campaign_links"."partner" or "campaign_links"."contact_id" is not null);
