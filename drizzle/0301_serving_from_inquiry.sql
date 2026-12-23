-- U07: after a minister accepts a ministry's inquiry, its owner or admin may invite them to a team. The account's address is read by the server alone,
-- to address the usual serving invitation; the ministry is shown the name only, and nothing is granted until the minister accepts that invitation.
CREATE FUNCTION public.inquiry_accepted_account(p_tenant uuid, p_inquiry uuid) RETURNS TABLE(account_id text, address text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public.inquiry_church_actor(p_tenant) IS NOT NULL THEN
    RETURN QUERY SELECT u.id, lower(u.email) FROM public.inquiries i JOIN public.minister_profiles m ON m.id = i.minister_id JOIN public.users u ON u.id = m.user_id
      WHERE i.id = p_inquiry AND i.sender_tenant_id = p_tenant AND i.status = 'accepted'
        AND NOT EXISTS (SELECT FROM public.inquiry_blocks b WHERE b.blocker_user_id = m.user_id AND b.blocked_tenant_id = p_tenant);
  END IF;
  PERFORM public.inquiry_close();
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.inquiry_accepted_account(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.inquiry_accepted_account(uuid, uuid) TO harvest_app;
