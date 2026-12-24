ALTER TABLE "campaign_drafts" DROP CONSTRAINT "campaign_draft_type";--> statement-breakpoint
ALTER TABLE "campaigns" DROP CONSTRAINT "campaign_type";--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "tools" text[];--> statement-breakpoint
ALTER TABLE "campaign_drafts" ADD CONSTRAINT "campaign_draft_type" CHECK ("campaign_drafts"."type" is null or "campaign_drafts"."type" in ('evangelistic_crusade', 'mission_trip', 'conference', 'local_outreach', 'fundraiser', 'church_planting', 'course_launch', 'custom_project'));--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaign_tools" CHECK (cardinality("campaigns"."tools") <= 18);--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaign_type" CHECK ("campaigns"."type" in ('evangelistic_crusade', 'mission_trip', 'conference', 'local_outreach', 'fundraiser', 'church_planting', 'course_launch', 'custom_project'));--> statement-breakpoint
-- Owners and admins choose the tools on a live campaign, under the same update policy as its status (0092). Existing campaigns
-- stay null, which shows everything, so nothing a ministry already uses disappears.
GRANT UPDATE (tools) ON public.campaigns TO harvest_app;
