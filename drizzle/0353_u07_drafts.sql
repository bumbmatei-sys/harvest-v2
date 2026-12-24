ALTER TABLE "linked_drafts" DROP CONSTRAINT "linked_drafts_kinds";--> statement-breakpoint
ALTER TABLE "linked_drafts" ADD CONSTRAINT "linked_drafts_kinds" CHECK ("linked_drafts"."source_kind" in ('article','event','doc','project') and "linked_drafts"."target_kind" in ('social','newsletter','lesson','article','workbook','report')
    and "linked_drafts"."source_hash" ~ '^[0-9a-f]{64}$');