-- A dropped connection leaves a pending social upload that counts toward the ministry's five. Before a new upload, the ones whose permission to send ran
-- out an hour ago are retired: they stop counting at once, and the social upload clean-up removes the stored file and only then the record, so no file
-- is ever left without a record that names it. The app cannot write social_retired_at itself.
CREATE FUNCTION public.social_upload_retire_stale(p_tenant uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor text := nullif(current_setting('app.user_id', true), '');
  previous_cleanup text := current_setting('app.social_upload_cleanup', true);
  previous_definer text := current_setting('app.social_definer', true);
  previous_worker text := current_setting('app.social_inbox_worker', true);
  retired integer;
BEGIN
  IF actor IS NULL OR p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid
    OR NOT EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor
      AND public.access_role(m.tenant_id, m.user_id, 'social', m.role_id) IN ('owner', 'admin')) THEN
    RAISE insufficient_privilege;
  END IF;
  PERFORM set_config('app.social_upload_cleanup', 'on', true);
  PERFORM set_config('app.social_definer', 'on', true);
  PERFORM set_config('app.social_inbox_worker', 'on', true);
  -- The update reads each row again under its lock: one a confirm has just taken hold of stays.
  UPDATE public.files f SET social_retired_at = now()
    WHERE f.tenant_id = p_tenant AND f.social_upload AND f.status = 'pending' AND f.social_retired_at IS NULL
      AND f.updated_at < now() - interval '65 minutes' AND coalesce(f.social_confirm_until, '-infinity') <= now()
      AND NOT public.social_upload_in_use(f.tenant_id, f.id);
  GET DIAGNOSTICS retired = ROW_COUNT;
  PERFORM set_config('app.social_upload_cleanup', coalesce(previous_cleanup, ''), true);
  PERFORM set_config('app.social_definer', coalesce(previous_definer, ''), true);
  PERFORM set_config('app.social_inbox_worker', coalesce(previous_worker, ''), true);
  RETURN retired;
END $$;
REVOKE ALL ON FUNCTION public.social_upload_retire_stale(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.social_upload_retire_stale(uuid) TO harvest_app;
