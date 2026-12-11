-- A contact merge already holds both contact locks and checks owner/admin and ministry access.
-- Let its owner copy stars within that ministry using the same private scope as the erasure trigger.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY crm_contact_stars_merge_insert ON public.crm_contact_stars FOR INSERT TO %I
    WITH CHECK (tenant_id::text = nullif(current_setting('app.crm_contact_stars_erase', true), '')
      AND tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$p$, current_user);
END $$;
--> statement-breakpoint
-- Copy before the existing merge rekeys and erases the source. The target's existing star wins for
-- each user who starred both, and the erasure trigger still clears the source stars for every user.
DO $migration$
DECLARE
  original text := pg_catalog.pg_get_functiondef('public.merge_contacts_scoped(uuid, uuid, uuid)'::regprocedure);
  anchor constant text := '  merged := public.merge_contacts_before_crm_forms(p_tenant, p_target, p_source);';
  hook constant text := $hook$
  DECLARE prior_star_scope text := current_setting('app.crm_contact_stars_erase', true);
  BEGIN
    PERFORM set_config('app.crm_contact_stars_erase', p_tenant::text, true);
    INSERT INTO public.crm_contact_stars (tenant_id, user_id, contact_id, created_at)
      SELECT tenant_id, user_id, p_target, created_at FROM public.crm_contact_stars
      WHERE tenant_id = p_tenant AND contact_id = p_source
      ON CONFLICT (tenant_id, user_id, contact_id) DO NOTHING;
    PERFORM set_config('app.crm_contact_stars_erase', coalesce(prior_star_scope, ''), true);
  END;
$hook$;
  patched text := pg_catalog.replace(original, anchor, hook || anchor);
BEGIN
  IF pg_catalog.length(patched) - pg_catalog.length(original) <> pg_catalog.length(hook) THEN
    RAISE EXCEPTION '0196: expected one contact merge insertion point';
  END IF;
  EXECUTE patched;
END
$migration$;
