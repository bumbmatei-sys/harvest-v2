-- M4b Connect on phones: one ministry-wide, newest-first page of response metadata across every campaign.
-- Same visibility as read_pending_response_metadata (HC-DEC2): owner/admin of the ministry in the current tenant context only,
-- one bounded page (default 50, max 200) on a keyset cursor, metadata only (no name, contact method, answers, submission key
-- or CRM link), and one counts-only audit row written in the same transaction as the read. Pending and associated rows are
-- listed; erased tombstones are not. Owners and admins can already read associated rows directly (campaign_responses_restricted_read).
-- No new table, policy or app.* setting: the definer reads through the existing tenant-keyed owner policies.
CREATE FUNCTION public.read_connect_responses_ministry(p_tenant uuid, p_status text DEFAULT NULL, p_limit integer DEFAULT 50,
  p_before_submitted timestamp with time zone DEFAULT NULL, p_before_id uuid DEFAULT NULL)
RETURNS TABLE(response_id uuid, campaign_id uuid, link_id uuid, form_version_id uuid, notice_version_id uuid, status text,
  submitted_at timestamp with time zone, expires_at timestamp with time zone, active_purposes text[], cursor_key text, has_more boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); read_count integer; page_size integer := least(greatest(coalesce(p_limit, 50), 1), 200);
BEGIN
  IF p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid OR actor IS NULL THEN
    RAISE EXCEPTION 'response list access denied' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor
    AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin') FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'response list access denied' USING ERRCODE = '42501'; END IF;
  IF (p_before_submitted IS NULL) <> (p_before_id IS NULL) THEN RAISE EXCEPTION 'invalid page cursor' USING ERRCODE = '22023'; END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('pending', 'associated') THEN RAISE EXCEPTION 'invalid status filter' USING ERRCODE = '22023'; END IF;
  RETURN QUERY
    WITH page AS (
      SELECT r.id AS rid, r.campaign_id AS rcampaign, r.link_id AS rlink, r.form_version_id AS rform, v.notice_version_id AS rnotice,
        r.status AS rstatus, r.submitted_at AS rsubmitted, r.expires_at AS rexpires,
        -- After expiry nothing is in force, matching connect_response_purpose_active.
        COALESCE((SELECT array_agg(DISTINCT g.purpose ORDER BY g.purpose) FROM public.campaign_response_consents g
          WHERE g.tenant_id = r.tenant_id AND g.response_id = r.id AND g.status = 'granted' AND g.redacted_at IS NULL AND r.expires_at > now()
            AND NOT EXISTS (SELECT 1 FROM public.campaign_response_consents w WHERE w.tenant_id = r.tenant_id AND w.response_id = r.id
              AND w.purpose = g.purpose AND w.status = 'withdrawn')), ARRAY[]::text[]) AS rpurposes
      FROM public.campaign_responses r
      LEFT JOIN public.form_versions v ON v.tenant_id = r.tenant_id AND v.id = r.form_version_id
      WHERE r.tenant_id = p_tenant AND r.status IN ('pending', 'associated') AND (p_status IS NULL OR r.status = p_status)
        AND (p_before_id IS NULL OR (r.submitted_at, r.id) < (p_before_submitted, p_before_id))
      ORDER BY r.submitted_at DESC, r.id DESC
      LIMIT page_size + 1),
    numbered AS (SELECT page.*, row_number() OVER (ORDER BY page.rsubmitted DESC, page.rid DESC) AS rn, count(*) OVER () AS total FROM page)
    SELECT n.rid, n.rcampaign, n.rlink, n.rform, n.rnotice, n.rstatus, n.rsubmitted, n.rexpires, n.rpurposes,
      -- Exact (microsecond) cursor position: a JS Date would round it.
      n.rsubmitted::text, n.total > page_size
    FROM numbered n WHERE n.rn <= page_size ORDER BY n.rn;
  GET DIAGNOSTICS read_count = ROW_COUNT;
  -- Counts only (rows returned in this page, no ids). The read and its audit row commit or fail together.
  INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata)
    VALUES (p_tenant, actor, 'connect.responses.read', p_tenant::text, jsonb_build_object('count', read_count::text, 'status', coalesce(p_status, 'all')));
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.read_connect_responses_ministry(uuid, text, integer, timestamptz, uuid) FROM PUBLIC, harvest_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.read_connect_responses_ministry(uuid, text, integer, timestamptz, uuid) TO harvest_app;
