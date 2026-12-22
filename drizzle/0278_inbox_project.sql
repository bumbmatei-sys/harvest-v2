ALTER TABLE "social_inbox_items" ADD COLUMN "campaign_id" uuid;--> statement-breakpoint
ALTER TABLE "social_inbox_items" ADD CONSTRAINT "social_inbox_item_campaign_fk" FOREIGN KEY ("tenant_id","campaign_id") REFERENCES "public"."campaigns"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "social_inbox_item_campaign_idx" ON "social_inbox_items" USING btree ("tenant_id","campaign_id") WHERE "social_inbox_items"."campaign_id" is not null;--> statement-breakpoint
-- Column-level grant, as for the item's other workflow fields (0070).
GRANT UPDATE (campaign_id) ON public.social_inbox_items TO harvest_app;
