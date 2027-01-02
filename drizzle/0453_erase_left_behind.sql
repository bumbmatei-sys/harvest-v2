-- Deleting an account or erasing a person left some of their details behind.
--
-- New owner rules, each open only while account_delete runs (account_erase_active), for the rows that name this person.
CREATE POLICY account_erase_workspace_invitations ON public.workspace_invitations FOR ALL TO CURRENT_USER
  USING (public.account_erase_active() AND (accepted_by = nullif(current_setting('app.user_id', true), '') OR email LIKE 'deleted-%@deleted.invalid'
    OR email = (SELECT pg_catalog.lower(u.email) FROM public.users u WHERE u.id = nullif(current_setting('app.user_id', true), ''))))
  WITH CHECK (public.account_erase_active() AND email LIKE 'deleted-%@deleted.invalid');--> statement-breakpoint
CREATE POLICY account_erase_campaign_invitations ON public.campaign_draft_invitations FOR ALL TO CURRENT_USER
  USING (public.account_erase_active() AND (accepted_by = nullif(current_setting('app.user_id', true), '') OR email LIKE 'deleted-%@deleted.invalid'
    OR email = (SELECT pg_catalog.lower(u.email) FROM public.users u WHERE u.id = nullif(current_setting('app.user_id', true), ''))))
  WITH CHECK (public.account_erase_active() AND email LIKE 'deleted-%@deleted.invalid');--> statement-breakpoint
CREATE POLICY account_erase_live_comments ON public.community_live_comments FOR ALL TO CURRENT_USER
  USING (public.account_erase_active() AND (author_id = nullif(current_setting('app.user_id', true), '') OR author_id IS NULL))
  WITH CHECK (public.account_erase_active() AND author_id IS NULL);--> statement-breakpoint
DO $$
DECLARE definition text := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure); step record;
BEGIN
  FOR step IN SELECT * FROM (VALUES
    -- The notice's only owner rule is the plan definer's, so the delete found nothing.
    ($a$DELETE FROM public.ministry_intake_notices WHERE recipient_user_id = actor;$a$,
     $b$PERFORM set_config('app.plan_definer', 'on', true);
  DELETE FROM public.ministry_intake_notices WHERE recipient_user_id = actor;
  PERFORM set_config('app.plan_definer', '', true);$b$),
    ($a$PERFORM public.serving_account_erase(actor, old_email);$a$,
     $b$-- Invitations they answered, or that were sent to their address and are over, keep no address.
  UPDATE public.workspace_invitations SET email = 'deleted-' || ref::text || '@deleted.invalid'
    WHERE status <> 'pending' AND (accepted_by = actor OR email = pg_catalog.lower(old_email));
  UPDATE public.campaign_draft_invitations SET email = 'deleted-' || ref::text || '@deleted.invalid'
    WHERE kind = 'email' AND status <> 'pending' AND (accepted_by = actor OR email = pg_catalog.lower(old_email));
  PERFORM set_config('app.platform_staff', 'on', true);
  DELETE FROM public.platform_invitations WHERE email = pg_catalog.lower(old_email);
  PERFORM set_config('app.platform_staff', '', true);
  UPDATE public.community_live_comments SET author_id = NULL WHERE author_id = actor;
  -- What the file check and the clean-up need (the key, the checksum, the state) stays.
  PERFORM set_config('app.file_scan', 'on', true);
  UPDATE public.file_scans SET name = '', uploader_id = NULL WHERE uploader_id = actor;
  PERFORM set_config('app.file_scan', '', true);
  PERFORM public.serving_account_erase(actor, old_email);$b$)
  ) AS s(anchor, wanted) LOOP
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, step.anchor, '')) <> pg_catalog.length(step.anchor) THEN
      RAISE EXCEPTION '0453: unexpected body of account_delete near %', step.anchor; END IF;
    definition := pg_catalog.replace(definition, step.anchor, step.wanted);
  END LOOP;
  EXECUTE definition;
END $$;--> statement-breakpoint
-- Erasing a person ends the ministry's open invitations to their own addresses, as for volunteer invitations (serving_contact_erased). A merge is not
-- an erasure.
CREATE FUNCTION public.invitations_contact_erased() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous_access text := current_setting('app.access_tenant', true); previous_campaign text := current_setting('app.campaign_invite_tenant', true);
  addresses text[];
BEGIN
  IF coalesce(current_setting('app.merge_source', true), '') = OLD.id::text THEN RETURN NEW; END IF;
  SELECT array_agg(pg_catalog.lower(i.normalized_value)) INTO addresses FROM (SELECT * FROM public.crm_opened_identifiers(OLD.tenant_id, OLD.id)
    UNION ALL SELECT * FROM public.crm_unsealed_identifiers(OLD.tenant_id, OLD.id)) i WHERE i.kind = 'email';
  IF addresses IS NULL THEN RETURN NEW; END IF;
  PERFORM set_config('app.access_tenant', OLD.tenant_id::text, true);
  PERFORM set_config('app.campaign_invite_tenant', OLD.tenant_id::text, true);
  UPDATE public.workspace_invitations SET status = 'revoked', email = 'deleted-' || pg_catalog.gen_random_uuid()::text || '@deleted.invalid', responded_at = pg_catalog.now()
    WHERE tenant_id = OLD.tenant_id AND status = 'pending' AND email = ANY (addresses);
  UPDATE public.campaign_draft_invitations SET status = 'revoked', email = 'deleted-' || pg_catalog.gen_random_uuid()::text || '@deleted.invalid', responded_at = pg_catalog.now()
    WHERE tenant_id = OLD.tenant_id AND status = 'pending' AND email = ANY (addresses);
  PERFORM set_config('app.access_tenant', coalesce(previous_access, ''), true);
  PERFORM set_config('app.campaign_invite_tenant', coalesce(previous_campaign, ''), true);
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.invitations_contact_erased() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER invitations_contact_erased BEFORE UPDATE OF erased_at ON public.contacts
  FOR EACH ROW WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL) EXECUTE FUNCTION public.invitations_contact_erased();
