-- The one moment a newsletter is dated with, and the time zone to write it in: the campaign's planned time in its own zone
-- (the ministry's when it was sent at once). An automation email has no planned time, only the ministry's zone.
CREATE FUNCTION public.newsletter_send_moment(p_tenant uuid, p_campaign uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE zone text; chosen text; planned timestamptz;
BEGIN
  IF session_user <> 'harvest_worker' THEN RAISE insufficient_privilege; END IF;
  PERFORM set_config('app.nl_send_worker', 'on', true);
  PERFORM set_config('app.nl_send_tenant', p_tenant::text, true);
  SELECT time_zone INTO zone FROM public.workspaces WHERE tenant_id = p_tenant;
  IF p_campaign IS NOT NULL THEN
    SELECT scheduled_at, timezone INTO planned, chosen FROM public.newsletter_campaigns WHERE tenant_id = p_tenant AND id = p_campaign;
  END IF;
  RETURN jsonb_build_object('at', planned, 'timeZone', coalesce(nullif(chosen, 'UTC'), zone, 'UTC'));
END $$;
REVOKE ALL ON FUNCTION public.newsletter_send_moment(uuid, uuid) FROM PUBLIC, harvest_app;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN
    GRANT EXECUTE ON FUNCTION public.newsletter_send_moment(uuid, uuid) TO harvest_worker;
  END IF;
END $$;
