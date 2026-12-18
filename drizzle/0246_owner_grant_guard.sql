-- One owned ministry per account (founder decision, 17 Dec 2026). Granting the owner role through the access change could give someone a second
-- owned ministry: the change ran as a definer that could not see the target's memberships in other ministries (row-level security shows only the
-- current ministry to a definer). This migration lets the definer read one target's memberships, and patches the deployed definition of
-- public.workspace_access_change (0113, 0147) exactly once: a grant of owner to someone who already owns another ministry is refused with the
-- outcome `owned_elsewhere`, under the same per-account advisory lock the create and transfer paths take.
--> statement-breakpoint
-- Read access only for the access-change definer: it sets app.access_target to one person for the duration of its check. The application role never
-- matches (its own reads use memberships_discover and memberships_tenant).
CREATE POLICY membership_target_definer ON public.workspace_members FOR SELECT TO PUBLIC
  USING (current_user <> 'harvest_app' AND user_id = nullif(current_setting('app.access_target', true), ''));
--> statement-breakpoint
DO $patch$
DECLARE
  def text := pg_catalog.pg_get_functiondef('public.workspace_access_change(text,text,jsonb,boolean)'::regprocedure);
  needle text := '  -- Grants first, then the role';
  block text := $block$  -- One owned ministry per account: a new owner must not already own another ministry. Only the definer can read the other ministries (see the policy above).
  IF p_role = 'owner' AND target_role <> 'owner' THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user, 0));
    PERFORM pg_catalog.set_config('app.access_target', p_user, true);
    -- access_role passes owner through unchanged, so this asks the same question as the role test, through the one helper the guard expects.
    IF EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.user_id = p_user AND m.tenant_id <> t AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) = 'owner') THEN
      PERFORM pg_catalog.set_config('app.access_target', '', true);
      PERFORM pg_catalog.set_config('app.access_tenant', '', true);
      RETURN '{"outcome":"owned_elsewhere"}'::jsonb;
    END IF;
    PERFORM pg_catalog.set_config('app.access_target', '', true);
  END IF;
$block$;
  updated text;
BEGIN
  IF pg_catalog.length(def) - pg_catalog.length(pg_catalog.replace(def, needle, '')) <> pg_catalog.length(needle) THEN
    RAISE EXCEPTION 'Unexpected definition of public.workspace_access_change: the grants marker must occur exactly once.';
  END IF;
  updated := pg_catalog.replace(def, needle, block || needle);
  EXECUTE updated;
END
$patch$;
--> statement-breakpoint
-- The new policy reads app.access_target, so every scope reset that clears the definer flags must clear it too: blog_scope_clear, account_self_reset and
-- community_definer_reset, as 0244 did for app.ministry_plan_count (anchored on the campaign flag 0231 added). The anchor must match exactly once in each definition.
DO $reset$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.campaign_list_progress') || ',';
  addition constant text := quote_literal('app.access_target') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_catalog.pg_get_functiondef(signature::regprocedure);
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
      RAISE EXCEPTION 'expected one campaign scope anchor in %', signature;
    END IF;
    EXECUTE pg_catalog.replace(definition, anchor, anchor || addition);
  END LOOP;
END
$reset$;
