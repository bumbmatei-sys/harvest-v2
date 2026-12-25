ALTER TABLE "linked_drafts" DROP CONSTRAINT "linked_drafts_kinds";--> statement-breakpoint
ALTER TABLE "linked_drafts" ADD CONSTRAINT "linked_drafts_kinds" CHECK ("linked_drafts"."source_kind" in ('article','event','doc','project') and "linked_drafts"."target_kind" in ('social','newsletter','lesson','article','workbook','report')
    and "linked_drafts"."source_hash" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
ALTER TABLE "catalog_items" ADD COLUMN "next_item_id" uuid;--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_item_next_fk" FOREIGN KEY ("tenant_id","next_item_id") REFERENCES "public"."catalog_items"("tenant_id","id") ON DELETE SET NULL ("next_item_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_item_next" CHECK ("catalog_items"."next_item_id" is null or ("catalog_items"."kind" = 'course' and "catalog_items"."next_item_id" <> "catalog_items"."id"));--> statement-breakpoint
-- U07-04: the course offered after a finished one, by the address of the finished one. Only a published course that has its own page is named; a hidden
-- one, and one kept for a community, are not. Reads through the resolver's own scope settings, as the public page does.
CREATE FUNCTION public.catalog_next_course(p_slug text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE found_tenant uuid; next_id uuid; result jsonb;
BEGIN
  PERFORM set_config('app.catalog_slug', p_slug, true);
  SELECT i.tenant_id, i.next_item_id INTO found_tenant, next_id FROM public.catalog_items i WHERE i.slug = p_slug AND i.state = 'published' AND i.kind = 'course';
  PERFORM set_config('app.catalog_slug', '', true);
  IF next_id IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.catalog_tenant', found_tenant::text, true);
  SELECT jsonb_build_object('slug', i.slug, 'title', i.title) INTO result FROM public.catalog_items i
    WHERE i.tenant_id = found_tenant AND i.id = next_id AND i.kind = 'course' AND i.state = 'published' AND i.visibility IN ('public', 'listed', 'unlisted');
  PERFORM set_config('app.catalog_tenant', '', true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_next_course(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_next_course(text) TO harvest_app;--> statement-breakpoint
ALTER TABLE "campaign_reports" ADD COLUMN "evidence" uuid[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "campaign_reports" ADD CONSTRAINT "campaign_report_evidence" CHECK (cardinality("campaign_reports"."evidence") <= 20);--> statement-breakpoint
GRANT UPDATE (evidence) ON public.campaign_reports TO harvest_app;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD COLUMN "partner" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "campaign_link_partner" CHECK (not "campaign_links"."partner" or "campaign_links"."contact_id" is not null);
--> statement-breakpoint
-- The newest follow-up consent among the person's records in this ministry decides: a later grant supersedes an earlier withdrawal, so a fresh
-- response with fresh consent allows questions again. Asking from a case still needs that case's own consent to stand (followup_consent_effective).
CREATE OR REPLACE FUNCTION public.followup_offer_refused(p_tenant uuid, p_user text) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.tenant_id', true), ''); refused boolean;
BEGIN
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  -- A No stands until a Yes that is later on both clocks: when it was written down and when it was given. An older answer claimed or
  -- entered afterwards does not undo it.
  WITH theirs AS (
    SELECT k.status, k.recorded_at, k.occurred_at FROM public.contact_consents k
    WHERE k.tenant_id = p_tenant AND k.purpose = 'outreach_follow_up' AND k.redacted_at IS NULL AND k.contact_id IN (
      SELECT c.contact_id FROM public.connect_response_subjects s JOIN public.followup_cases c ON c.tenant_id = s.tenant_id AND c.response_id = s.response_id
      WHERE s.tenant_id = p_tenant AND s.user_id = p_user))
  SELECT EXISTS (SELECT 1 FROM theirs w WHERE w.status = 'withdrawn' AND NOT EXISTS (SELECT 1 FROM theirs n
    WHERE n.status = 'granted' AND n.recorded_at > w.recorded_at AND n.occurred_at > w.occurred_at)) INTO refused;
  PERFORM set_config('app.tenant_id', previous, true);
  RETURN coalesce(refused, false);
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.followup_offer_create(p_tenant uuid, p_case uuid, p_kind text, p_target uuid, p_title text, p_path text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); c public.followup_cases; person text; made uuid; prior_flag text := coalesce(current_setting('app.followup_offer', true), '');
BEGIN
  PERFORM set_config('app.followup_offer', 'on', true);
  c := public.followup_offer_case(p_tenant, p_case);
  SELECT s.user_id INTO person FROM public.connect_response_subjects s WHERE s.tenant_id = p_tenant AND s.response_id = c.response_id;
  IF c.state IN ('closed', 'withdrawn') OR NOT public.followup_consent_effective(p_tenant, c.response_id)
    OR (person IS NOT NULL AND public.followup_offer_refused(p_tenant, person)) THEN
    RAISE EXCEPTION 'follow-up consent is not in effect' USING ERRCODE = '23514';
  END IF;
  IF person IS NULL THEN RAISE EXCEPTION 'this person has no account' USING ERRCODE = '23514'; END IF;
  INSERT INTO public.followup_offers (tenant_id, case_id, user_id, kind, target_id, title, path, ministry, created_by)
    SELECT p_tenant, p_case, person, p_kind, p_target, left(p_title, 200), p_path, left(w.name, 200), actor FROM public.workspaces w WHERE w.tenant_id = p_tenant
    ON CONFLICT (tenant_id, user_id, kind, target_id) DO UPDATE SET status = 'waiting', case_id = excluded.case_id, title = excluded.title, path = excluded.path,
      ministry = excluded.ministry, created_by = excluded.created_by, created_at = now(), answered_at = NULL WHERE followup_offers.status = 'withdrawn'
    RETURNING id INTO made;
  IF made IS NULL THEN RAISE EXCEPTION 'already asked' USING ERRCODE = '23505'; END IF;
  INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata) VALUES (p_tenant, actor, 'followup.offer.ask', p_case::text,
    jsonb_build_object('kind', p_kind, 'target', p_target));
  PERFORM set_config('app.followup_offer', prior_flag, true);
  RETURN made;
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.followup_offers_for_case(p_tenant uuid, p_case uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); c public.followup_cases; person text; open boolean; manager boolean; answer jsonb; prior_flag text := coalesce(current_setting('app.followup_offer', true), '');
BEGIN
  PERFORM set_config('app.followup_offer', 'on', true);
  c := public.followup_offer_case(p_tenant, p_case);
  manager := public.followup_actor_role(p_tenant) IN ('owner', 'admin');
  SELECT s.user_id INTO person FROM public.connect_response_subjects s WHERE s.tenant_id = p_tenant AND s.response_id = c.response_id;
  open := person IS NOT NULL AND c.state NOT IN ('closed', 'withdrawn') AND public.followup_consent_effective(p_tenant, c.response_id)
    AND NOT public.followup_offer_refused(p_tenant, person);
  -- Each thing is asked once per person, so what was asked from any case is left out of what can be asked. The answers shown are those of the cases
  -- this person may see: all of them for an owner or admin, only their own assigned cases for a member.
  answer := jsonb_build_object('canAsk', open,
    'taken', coalesce((SELECT jsonb_agg(o.kind || ':' || o.target_id::text) FROM public.followup_offers o WHERE o.tenant_id = p_tenant AND o.user_id = person AND o.status <> 'withdrawn'), '[]'::jsonb),
    'offers', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'targetId', o.target_id, 'title', o.title,
      'status', CASE WHEN o.status = 'waiting' AND public.followup_offer_path(o.tenant_id, o.kind, o.target_id) IS NULL THEN 'unavailable' ELSE o.status END)
      ORDER BY o.created_at, o.id)
    FROM public.followup_offers o WHERE o.tenant_id = p_tenant AND o.user_id = person
      AND (manager OR EXISTS (SELECT FROM public.followup_cases own WHERE own.tenant_id = p_tenant AND own.id = o.case_id AND own.assignee_id = actor))), '[]'::jsonb));
  PERFORM set_config('app.followup_offer', prior_flag, true);
  RETURN answer;
END $$;--> statement-breakpoint
-- Whoever may run the volunteer teams sees a minister by their profile name until they accept, never by the account name.
CREATE OR REPLACE FUNCTION public.inquiry_minister_names(p_tenant uuid) RETURNS TABLE(account_id text, display_name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
BEGIN
  -- Sets the scope the profile reads need; who may ask is decided just below.
  PERFORM public.inquiry_church_actor(p_tenant);
  IF EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor
      AND public.access_role(m.tenant_id, m.user_id, 'volunteers', m.role_id) IN ('owner', 'admin')) THEN
    RETURN QUERY SELECT m.user_id, m.display_name FROM public.inquiries i JOIN public.minister_profiles m ON m.id = i.minister_id
      WHERE i.sender_tenant_id = p_tenant AND i.status = 'accepted';
  END IF;
  PERFORM public.inquiry_close();
END $$;
--> statement-breakpoint
-- A merge keeps the partner mark: the survivor's own link on the same project takes it over before the merged one goes.
CREATE OR REPLACE FUNCTION public.campaign_links_move_contact(p_tenant uuid, p_target uuid, p_source uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE public.campaign_links t SET partner = true FROM public.campaign_links l WHERE t.tenant_id = p_tenant AND t.contact_id = p_target
    AND l.tenant_id = p_tenant AND l.contact_id = p_source AND l.campaign_id = t.campaign_id AND l.partner;
  UPDATE public.campaign_links l SET contact_id = p_target WHERE l.tenant_id = p_tenant AND l.contact_id = p_source
    AND NOT EXISTS (SELECT 1 FROM public.campaign_links t WHERE t.tenant_id = p_tenant AND t.campaign_id = l.campaign_id AND t.contact_id = p_target);
  DELETE FROM public.campaign_links WHERE tenant_id = p_tenant AND contact_id = p_source;
END $$;
