-- The ministry ceiling for social uploads follows the largest plan (Max, 50 GB). The trigger's numbers stay in step with src/lib/social/upload-limits.ts
-- (a test compares them); a plan's own smaller storage is held by the plan capacity check, only under enforcement. The unfinished-upload limit (5) stays.
DROP TRIGGER social_upload_limits ON public.files;--> statement-breakpoint
CREATE TRIGGER social_upload_limits BEFORE INSERT OR UPDATE ON public.files
  FOR EACH ROW EXECUTE FUNCTION public.guard_social_upload_limits('5','50000000000');
