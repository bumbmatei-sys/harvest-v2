-- Download my data includes the caller's own notification preferences in each ministry.
DO $$ BEGIN
  EXECUTE format($policy$CREATE POLICY export_personal_entry ON public.crm_notification_preferences FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND user_id = nullif(current_setting('app.user_id', true), ''))$policy$, current_user);
  EXECUTE format($policy$CREATE POLICY export_personal_entry ON public.notification_area_preferences FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND user_id = nullif(current_setting('app.user_id', true), ''))$policy$, current_user);
END $$;--> statement-breakpoint
DO $$ DECLARE definition text; patched text;
  anchor constant text := $anchor$  LOOP
    IF pg_catalog.jsonb_array_length(section) > cap$anchor$;
  sections constant text := $sections$    UNION ALL
    SELECT 'taskNotificationPreferences', coalesce(jsonb_agg(x ORDER BY tenant_id), '[]') FROM (
      SELECT p.tenant_id, jsonb_build_object('ministryId', p.tenant_id, 'due', p.due, 'overdue', p.overdue, 'updatedAt', p.updated_at) x
      FROM public.crm_notification_preferences p WHERE p.user_id = actor ORDER BY p.tenant_id LIMIT cap + 1) q
    UNION ALL
    SELECT 'notificationAreaPreferences', coalesce(jsonb_agg(x ORDER BY tenant_id, area), '[]') FROM (
      SELECT p.tenant_id, p.area, jsonb_build_object('ministryId', p.tenant_id, 'area', p.area, 'enabled', p.enabled, 'updatedAt', p.updated_at) x
      FROM public.notification_area_preferences p WHERE p.user_id = actor ORDER BY p.tenant_id, p.area LIMIT cap + 1) q
$sections$;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, anchor, sections || anchor);
  IF pg_catalog.length(patched) - pg_catalog.length(definition) <> pg_catalog.length(sections) THEN
    RAISE EXCEPTION 'account_export: expected one section insertion point';
  END IF;
  EXECUTE patched;
END $$;
