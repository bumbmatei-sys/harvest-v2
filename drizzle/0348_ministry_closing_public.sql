-- U10-10 step 1: from the moment a ministry is closing, its public pages, join and submit paths and sends stop. Nothing is erased and the owner's undo
-- brings every page back, because pages are only hidden. Each surface asks public.ministry_closing() in one of three ways:
--   1. a restrictive read policy on the root table the surface reads (the public functions run as the table owner, so the policy binds them);
--   2. a thin wrapper around a person-facing function that lists or acts across ministries;
--   3. a trigger on the closing itself that cancels what was waiting to be sent (cancelled sends stay cancelled after an undo).

-- The table owner's policy on ministry_closings (0347) was unconditional. Like every other owner policy here it is now tied to a transaction setting:
-- the lookup below names the one ministry it asks about, and the owner's close and undo (and their replay) run inside that ministry.
ALTER POLICY ministry_closings_owner ON public.ministry_closings
  USING (tenant_id::text IN (current_setting('app.closing_lookup', true), current_setting('app.tenant_id', true)))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));--> statement-breakpoint
CREATE FUNCTION public.ministry_closed_at(p_tenant uuid) RETURNS timestamptz
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.closing_lookup', true), ''); result timestamptz;
BEGIN
  PERFORM set_config('app.closing_lookup', coalesce(p_tenant::text, ''), true);
  SELECT c.closed_at INTO result FROM public.ministry_closings c WHERE c.tenant_id = p_tenant;
  PERFORM set_config('app.closing_lookup', previous, true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.ministry_closed_at(uuid) FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.ministry_closing(p_tenant uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.ministry_closed_at(p_tenant) IS NOT NULL
$$;--> statement-breakpoint

-- A read policy runs as whoever reads the table, so any of them may ask; the answer is one boolean about an unguessable id.
GRANT EXECUTE ON FUNCTION public.ministry_closing(uuid) TO PUBLIC;--> statement-breakpoint

-- 1. Read policies, on the role the public functions run as (the table owner, under forced row security). The app role's own member and staff
-- policies are untouched: withTenant already refuses a closing ministry.
DO $$
DECLARE t text;
  -- app.closing_exempt is on only inside a function that must still see the row (leaving today).
  shown constant text := $s$coalesce(current_setting('app.closing_exempt', true), '') = 'on' OR NOT public.ministry_closing(tenant_id)$s$;
BEGIN
  -- Always hidden.
  FOREACH t IN ARRAY ARRAY['ministry_profiles','ministry_profile_fields','blog_settings','blog_external_assets','crm_form_addresses',
    'newsletter_signup_forms','campaign_response_links'] LOOP
    EXECUTE format('CREATE POLICY ministry_closing_hidden ON public.%I AS RESTRICTIVE FOR SELECT TO %I USING (%s)', t, current_user, shown);
  END LOOP;
  -- The gallery cleanup still sees every page, so it never takes a picture an undo needs.
  EXECUTE format($p$CREATE POLICY ministry_closing_hidden ON public.bio_pages AS RESTRICTIVE FOR SELECT TO %I
    USING (current_setting('app.bio_gallery_cleanup', true) = 'on' OR %s)$p$, current_user, shown);
  -- Hidden only from the public read named by its flag.
  EXECUTE format($p$CREATE POLICY ministry_closing_hidden ON public.discover_listings AS RESTRICTIVE FOR SELECT TO %I
    USING (coalesce(current_setting('app.discover_read', true), '') <> 'on' OR %s)$p$, current_user, shown);
  EXECUTE format($p$CREATE POLICY ministry_closing_hidden ON public.workspace_authors AS RESTRICTIVE FOR SELECT TO %I
    USING (coalesce(current_setting('app.author_read', true), '') <> 'on' OR %s)$p$, current_user, shown);
  -- church_page and home_church_set read the ministry's own row for someone who belongs to it.
  EXECUTE format($p$CREATE POLICY ministry_closing_hidden ON public.workspaces AS RESTRICTIVE FOR SELECT TO %I
    USING (coalesce(current_setting('app.home_church', true), '') <> 'on' OR %s)$p$, current_user, shown);
  EXECUTE format($p$CREATE POLICY ministry_closing_hidden ON public.workspace_invitations AS RESTRICTIVE FOR SELECT TO %I
    USING (coalesce(current_setting('app.access_token', true), '') = '' OR %s)$p$, current_user, shown);
  -- Communities close for members too. Leaving, account deletion and export, the member count and the purge jobs still see the row.
  EXECUTE format($p$CREATE POLICY ministry_closing_hidden ON public.communities AS RESTRICTIVE FOR SELECT TO %I
    USING (%s
      -- Already inside this ministry: withTenant has decided who may be there.
      OR tenant_id::text = current_setting('app.tenant_id', true)
      OR coalesce(current_setting('app.account_export', true), '') = 'on'
      OR public.account_erase_active()
      OR coalesce(current_setting('app.community_member_count', true), '') <> ''
      OR coalesce(current_setting('app.chat_purge', true), '') = 'on'
      OR coalesce(current_setting('app.dm_purge', true), '') = 'on'
      OR coalesce(current_setting('app.community_purge', true), '') <> '')$p$, current_user, shown);
END $$;--> statement-breakpoint
-- A member's own reads close too (the same rule: not inside the ministry's own context).
CREATE POLICY ministry_closing_member_hidden ON public.communities AS RESTRICTIVE FOR SELECT TO harvest_app
  USING (tenant_id::text = current_setting('app.tenant_id', true) OR NOT public.ministry_closing(tenant_id));--> statement-breakpoint
ALTER POLICY files_public_delivery ON public.files USING (
    nullif(current_setting('app.tenant_id', true), '') IS NULL AND
    nullif(current_setting('app.user_id', true), '') IS NULL AND
    id = nullif(current_setting('app.public_file_id', true), '')::uuid AND
    tenant_id = nullif(current_setting('app.public_file_tenant_id', true), '')::uuid AND
    visibility = 'public' AND status = 'ready' AND NOT public.ministry_closing(tenant_id));--> statement-breakpoint
CREATE POLICY ministry_closing_hidden ON public.docs AS RESTRICTIVE FOR SELECT TO harvest_app
  USING (coalesce(current_setting('app.docs_public_hash', true), '') = '' OR NOT public.ministry_closing(tenant_id));--> statement-breakpoint
-- The publishing, inbox, auto-DM and analytics workers reach a provider only through a connection their definer policy shows them.
ALTER POLICY social_connections_definer ON public.social_connections
  USING (current_setting('app.social_definer', true) = 'on' AND NOT public.ministry_closing(tenant_id))
  WITH CHECK (current_setting('app.social_definer', true) = 'on' AND NOT public.ministry_closing(tenant_id));--> statement-breakpoint

-- Gifts: the one "is giving hidden?" question every give page and ways-to-give read already asks.
CREATE OR REPLACE FUNCTION public.giving_hidden(p_tenant uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result boolean;
BEGIN
  IF public.ministry_closing(p_tenant) THEN RETURN true; END IF;
  PERFORM set_config('app.giving_definer', 'on', true);
  SELECT coalesce((SELECT s.hidden FROM public.giving_standing s WHERE s.tenant_id = p_tenant), false) INTO result;
  PERFORM set_config('app.giving_definer', '', true);
  RETURN result;
END $$;--> statement-breakpoint

-- Patch helper for this migration: each anchor must occur exactly once in the function as it now is.
CREATE FUNCTION pg_temp.ministry_patch(p_function text, p_anchor text, p_new text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE def text := pg_catalog.pg_get_functiondef(p_function::regprocedure);
BEGIN
  IF (pg_catalog.length(def) - pg_catalog.length(pg_catalog.replace(def, p_anchor, ''))) <> pg_catalog.length(p_anchor) THEN
    RAISE EXCEPTION '%: expected exactly one %', p_function, p_anchor;
  END IF;
  EXECUTE pg_catalog.replace(def, p_anchor, p_new);
END $$;--> statement-breakpoint
-- The new transaction flags are blanked by every scope reset, like every other flag an owner-role policy reads.
DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['public.account_self_reset()','public.blog_scope_clear()','public.community_definer_reset()'] LOOP
    PERFORM pg_temp.ministry_patch(f, $a$'app.account_erase'$a$, $n$'app.account_erase','app.closing_exempt','app.closing_lookup','app.ministry_cancel'$n$);
  END LOOP;
END $$;--> statement-breakpoint
-- Courses and products: while closing, only a person who already has the item still sees and opens it, until day 30, and nobody new enrols.
DO $$ DECLARE f constant text := 'public.catalog_access(text,text,uuid)'; BEGIN
  PERFORM pg_temp.ministry_patch(f, 'shelved boolean;', E'shelved boolean;\n  closing boolean;');
  PERFORM pg_temp.ministry_patch(f, $a$IF item.visibility IN ('hidden','community') THEN$a$, $n$closing := public.ministry_closing(item.tenant_id);
    IF closing THEN
      IF actor IS NULL OR public.ministry_closed_at(item.tenant_id) <= now() - interval '30 days' THEN EXIT resolve; END IF;
      PERFORM set_config('app.catalog_tenant',item.tenant_id::text,true);
      IF NOT EXISTS (SELECT FROM public.entitlements e WHERE e.tenant_id=item.tenant_id AND e.catalog_item_id=item.id AND e.user_id=actor
        AND e.revoked_at IS NULL AND e.valid_from<=now() AND (e.valid_until IS NULL OR e.valid_until>now())) THEN EXIT resolve; END IF;
      PERFORM set_config('app.catalog_tenant','',true);
    END IF;
    -- A hidden item is reached through its community's shelf, which is closed; who already has it keeps it.
    IF item.visibility IN ('hidden','community') AND NOT closing THEN$n$);
  PERFORM pg_temp.ministry_patch(f, E'IF p_action=\'enrol\' THEN\n', E'IF p_action=\'enrol\' AND NOT closing THEN\n');
END $$;--> statement-breakpoint
-- A campaign team invitation of a closing ministry cannot be accepted; it answers like a link that never existed.
DO $$ BEGIN
  PERFORM pg_temp.ministry_patch('public.campaign_invitation_accept(text)', $a$PERFORM set_config('app.campaign_invite_tenant', inv.tenant_id::text, true);$a$,
    $n$IF public.ministry_closing(inv.tenant_id) THEN
    PERFORM set_config('app.campaign_invite_token', previous_token, true);
    RETURN '{"outcome":"not_found"}'::jsonb;
  END IF;
  PERFORM set_config('app.campaign_invite_tenant', inv.tenant_id::text, true);$n$);
END $$;--> statement-breakpoint
-- Leaving a community of a closing ministry still works.
DO $$ BEGIN
  PERFORM pg_temp.ministry_patch('public.community_leave(text,text,text)', $a$PERFORM set_config('app.community_resolve_slug'$a$,
    $n$PERFORM set_config('app.closing_exempt', 'on', true);
  PERFORM set_config('app.community_resolve_slug'$n$);
END $$;--> statement-breakpoint

-- 2. Wrappers. The old body keeps its behaviour under a new name that the app can no longer call.
ALTER FUNCTION public.followed_ministries() RENAME TO followed_ministries_all;--> statement-breakpoint
CREATE FUNCTION public.followed_ministries() RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(x.item ORDER BY x.n) FILTER (WHERE NOT public.ministry_closing((x.item->>'tenantId')::uuid)), '[]'::jsonb)
    FROM jsonb_array_elements(public.followed_ministries_all()) WITH ORDINALITY AS x(item, n)
$$;--> statement-breakpoint
ALTER FUNCTION public.serving_mine() RENAME TO serving_mine_all;--> statement-breakpoint
CREATE FUNCTION public.serving_mine() RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE found jsonb := public.serving_mine_all();
BEGIN
  RETURN jsonb_build_object(
    'invitations', (SELECT coalesce(jsonb_agg(x.item ORDER BY x.n), '[]'::jsonb) FROM jsonb_array_elements(found->'invitations') WITH ORDINALITY AS x(item, n)
      WHERE NOT public.ministry_closing((x.item->>'ministryId')::uuid)),
    'ministries', (SELECT coalesce(jsonb_agg(x.item ORDER BY x.n), '[]'::jsonb) FROM jsonb_array_elements(found->'ministries') WITH ORDINALITY AS x(item, n)
      WHERE NOT public.ministry_closing((x.item->>'ministryId')::uuid)));
END $$;--> statement-breakpoint
ALTER FUNCTION public.serving_respond(uuid,text,boolean) RENAME TO serving_respond_open;--> statement-breakpoint
-- Declining and "don't invite me again" still work; only accepting is refused.
CREATE FUNCTION public.serving_respond(p_invitation uuid, p_action text, p_adult boolean) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF p_action = 'accept' AND EXISTS (SELECT FROM public.volunteer_invitations i WHERE i.id = p_invitation AND public.ministry_closing(i.tenant_id)) THEN
    RETURN '{"outcome":"missing"}'::jsonb;
  END IF;
  RETURN public.serving_respond_open(p_invitation, p_action, p_adult);
END $$;--> statement-breakpoint
ALTER FUNCTION public.serving_confirm(uuid,uuid,timestamptz) RENAME TO serving_confirm_open;--> statement-breakpoint
CREATE FUNCTION public.serving_confirm(p_tenant uuid, p_slot uuid, p_seen timestamptz) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public.ministry_closing(p_tenant) THEN RETURN '{"outcome":"missing"}'::jsonb; END IF;
  RETURN public.serving_confirm_open(p_tenant, p_slot, p_seen);
END $$;--> statement-breakpoint
ALTER FUNCTION public.service_for_volunteer(uuid,uuid) RENAME TO service_for_volunteer_open;--> statement-breakpoint
CREATE FUNCTION public.service_for_volunteer(p_tenant uuid, p_service uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public.ministry_closing(p_tenant) THEN RETURN NULL; END IF;
  RETURN public.service_for_volunteer_open(p_tenant, p_service);
END $$;--> statement-breakpoint
ALTER FUNCTION public.workspace_ownership_transfer(uuid,text,text,uuid) RENAME TO workspace_ownership_transfer_open;--> statement-breakpoint
CREATE FUNCTION public.workspace_ownership_transfer(p_tenant uuid, p_action text, p_recipient text, p_offer uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF p_action IN ('offer', 'accept') AND public.ministry_closing(p_tenant) THEN RETURN '{"outcome":"not_found"}'::jsonb; END IF;
  RETURN public.workspace_ownership_transfer_open(p_tenant, p_action, p_recipient, p_offer);
END $$;--> statement-breakpoint
ALTER FUNCTION public.ministry_fake_checkout(uuid,text,text,text,uuid,bigint) RENAME TO ministry_fake_checkout_open;--> statement-breakpoint
CREATE FUNCTION public.ministry_fake_checkout(p_tenant uuid, p_request text, p_kind text, p_cadence text, p_item uuid, p_amount bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public.ministry_closing(p_tenant) THEN RETURN '{"outcome":"missing"}'::jsonb; END IF;
  RETURN public.ministry_fake_checkout_open(p_tenant, p_request, p_kind, p_cadence, p_item, p_amount);
END $$;--> statement-breakpoint
DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['followed_ministries()','serving_mine()','serving_respond(uuid,text,boolean)',
    'serving_confirm(uuid,uuid,timestamptz)','service_for_volunteer(uuid,uuid)','workspace_ownership_transfer(uuid,text,text,uuid)',
    'ministry_fake_checkout(uuid,text,text,text,uuid,bigint)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO harvest_app', f);
    EXECUTE 'REVOKE ALL ON FUNCTION public.' || regexp_replace(f, '\(', CASE WHEN f LIKE 'followed%' OR f LIKE 'serving_mine%' THEN '_all(' ELSE '_open(' END) || ' FROM PUBLIC, harvest_app';
  END LOOP;
END $$;--> statement-breakpoint

-- 3. Sends. What is waiting when the ministry closes is cancelled for good (a restore replay repeats it, as it inserts the same row).
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['newsletter_campaigns','newsletter_deliveries','newsletter_automation_runs','social_auto_dm_jobs',
    'social_inbox_replies','community_email_deliveries','connect_invitations','blog_posts','blog_external_jobs','crm_webhook_deliveries'] LOOP
    EXECUTE format($p$CREATE POLICY ministry_closing_cancel ON public.%I TO %I
      USING (tenant_id = nullif(current_setting('app.ministry_cancel', true), '')::uuid)
      WITH CHECK (tenant_id = nullif(current_setting('app.ministry_cancel', true), '')::uuid)$p$, t, current_user);
  END LOOP;
END $$;--> statement-breakpoint
-- social_posts takes the same reach through the owner policy it already has.
ALTER POLICY social_posts_definer ON public.social_posts
  USING (current_setting('app.social_definer', true) = 'on' OR tenant_id = nullif(current_setting('app.ministry_cancel', true), '')::uuid)
  WITH CHECK (current_setting('app.social_definer', true) = 'on' OR tenant_id = nullif(current_setting('app.ministry_cancel', true), '')::uuid);--> statement-breakpoint
CREATE FUNCTION public.ministry_closing_cancel() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.ministry_cancel', true), '');
BEGIN
  PERFORM set_config('app.ministry_cancel', NEW.tenant_id::text, true);
  UPDATE public.newsletter_deliveries SET state = 'skipped', skip_reason = 'cancelled', lease = NULL, lease_until = NULL WHERE tenant_id = NEW.tenant_id AND state = 'queued';
  UPDATE public.newsletter_campaigns SET state = 'cancelled', version = version + 1 WHERE tenant_id = NEW.tenant_id AND state IN ('scheduled', 'sending');
  UPDATE public.newsletter_automation_runs SET state = 'stopped', stop_reason = 'automation_changed', finished_at = clock_timestamp(), attempt_id = NULL, lease = NULL, lease_until = NULL
    WHERE tenant_id = NEW.tenant_id AND state = 'active';
  UPDATE public.social_posts SET status = 'cancelled', version = version + 1, updated_at = now() WHERE tenant_id = NEW.tenant_id AND status = 'scheduled';
  UPDATE public.social_auto_dm_jobs SET state = 'cancelled', lease = NULL, leased_until = NULL WHERE tenant_id = NEW.tenant_id AND state IN ('queued', 'leased');
  UPDATE public.social_inbox_replies SET state = 'cancelled', lease_id = NULL, lease_until = NULL, version = version + 1 WHERE tenant_id = NEW.tenant_id AND state IN ('queued', 'leased');
  UPDATE public.community_email_deliveries SET status = 'skipped', locked_until = NULL WHERE tenant_id = NEW.tenant_id AND status IN ('queued', 'failed');
  UPDATE public.connect_invitations SET status = 'failed', envelope = NULL, lease = NULL, locked_at = NULL WHERE tenant_id = NEW.tenant_id AND status IN ('queued', 'running');
  UPDATE public.blog_posts SET status = 'draft', publish_at = NULL, version = version + 1, updated_at = now() WHERE tenant_id = NEW.tenant_id AND status = 'scheduled';
  UPDATE public.blog_external_jobs SET finished_at = now(), lease = NULL, lease_until = NULL WHERE tenant_id = NEW.tenant_id AND finished_at IS NULL;
  UPDATE public.crm_webhook_deliveries SET status = 'cancelled', locked_at = NULL, lock_token = NULL, updated_at = now() WHERE tenant_id = NEW.tenant_id AND status IN ('pending', 'in_flight');
  PERFORM set_config('app.ministry_cancel', previous, true);
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.ministry_closing_cancel() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER ministry_closing_cancel AFTER INSERT ON public.ministry_closings FOR EACH ROW EXECUTE FUNCTION public.ministry_closing_cancel();--> statement-breakpoint
-- What a webhook or a background step would queue while the ministry is closing is never queued, so an undo does not send it late.
CREATE FUNCTION public.ministry_closing_skip() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public.ministry_closing(NEW.tenant_id) THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.ministry_closing_skip() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER ministry_closing_skip BEFORE INSERT ON public.social_auto_dm_jobs FOR EACH ROW EXECUTE FUNCTION public.ministry_closing_skip();--> statement-breakpoint
CREATE TRIGGER ministry_closing_skip BEFORE INSERT ON public.community_email_deliveries FOR EACH ROW EXECUTE FUNCTION public.ministry_closing_skip();--> statement-breakpoint
CREATE TRIGGER ministry_closing_skip BEFORE INSERT ON public.newsletter_automation_runs FOR EACH ROW EXECUTE FUNCTION public.ministry_closing_skip();--> statement-breakpoint
CREATE TRIGGER ministry_closing_skip BEFORE INSERT ON public.crm_webhook_deliveries FOR EACH ROW EXECUTE FUNCTION public.ministry_closing_skip();
