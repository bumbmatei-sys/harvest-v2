-- A newsletter that has not started is not sent more than 24 hours after its scheduled time; a started send (state 'sending') still finishes.
-- The claim function is the only thing changed. It keeps the QA scoping that 0167 patched into it.
CREATE OR REPLACE FUNCTION public.newsletter_delivery_claim(p_limit integer,p_seconds integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb;
BEGIN
  IF session_user<>'harvest_worker' THEN RAISE insufficient_privilege; END IF;
  PERFORM set_config('app.nl_send_worker','on',true);
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 OR p_seconds IS NULL OR p_seconds NOT BETWEEN 2 AND 300 THEN RAISE invalid_parameter_value; END IF;
  -- A lease left by a worker that died would block "Change time" for good, since a missed newsletter is never claimed again.
  UPDATE public.newsletter_deliveries d SET lease=NULL,lease_until=NULL
    FROM public.newsletter_campaigns c
    WHERE c.tenant_id=d.tenant_id AND c.id=d.campaign_id AND c.state='scheduled'
      AND c.scheduled_at<=clock_timestamp()-interval '24 hours'
      AND d.state='queued' AND d.attempted_at IS NULL AND d.lease_until<=clock_timestamp();
  WITH eligible AS (
    SELECT d.tenant_id,d.id FROM public.newsletter_deliveries d JOIN public.newsletter_campaigns c
      ON c.tenant_id=d.tenant_id AND c.id=d.campaign_id AND c.revision=d.revision
    WHERE d.state='queued'
      AND (nullif(current_setting('app.qa_newsletter_campaign',true),'') IS NULL
        OR d.tenant_id::text||'/'||d.campaign_id::text=current_setting('app.qa_newsletter_campaign',true))
      AND c.state IN ('scheduled','sending') AND c.frozen_at IS NOT NULL
      AND c.scheduled_at<=clock_timestamp() AND d.selected_at>clock_timestamp()-interval '2160 hours'
      AND (c.state='sending' OR c.scheduled_at>clock_timestamp()-interval '24 hours')
      AND d.next_check_at<=clock_timestamp() AND (d.lease_until IS NULL OR d.lease_until<=clock_timestamp())
    ORDER BY d.next_check_at,d.id LIMIT p_limit FOR UPDATE OF d SKIP LOCKED
  ), claimed AS (
    UPDATE public.newsletter_deliveries d SET lease=gen_random_uuid(),lease_until=clock_timestamp()+make_interval(secs=>p_seconds)
      FROM eligible e WHERE d.tenant_id=e.tenant_id AND d.id=e.id
    RETURNING d.tenant_id,d.id,d.lease
  ) SELECT coalesce(jsonb_agg(jsonb_build_object('tenant',tenant_id,'key',id,'lease',lease)),'[]'::jsonb) INTO result FROM claimed;
  PERFORM set_config('app.qa_newsletter_campaign','',true);
  PERFORM set_config('app.nl_send_worker','',true);
  RETURN result;
END $$;
