-- U08-02: the thank-you step joins the known steps, and a step remembers that it is failing (one notice to the owner until it works again).
ALTER TABLE "automation_steps" DROP CONSTRAINT "automation_steps_known";--> statement-breakpoint
ALTER TABLE "automation_steps" ADD COLUMN "failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automation_steps" ADD COLUMN "failure_read_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automation_steps" ADD CONSTRAINT "automation_steps_known" CHECK ("automation_steps"."step" in ('followup_task','thanks_task','project_report') and (not "automation_steps"."enabled" or "automation_steps"."enabled_at" is not null));