-- HC-18 church names (founder, 10 Dec 2026): the referral lists and the liaison's detail name the other church. Each
-- inbox row carries the sending church's name, each sent row the receiving church's name, and the detail read the
-- sending church's name, as counterpartName. It is the church's current published public profile name, the name the
-- church network and the directory already show (church_referral_public_name, without its row locks: a read takes
-- no share locks on profiles). It is null when that church has no published public name, and the screens then show a
-- neutral label. Lists still carry no details of the person: the payload stays behind the audited detail read.
-- No new setting: the helper runs inside the referral definers, whose app.church_referral scope already opens the
-- owner's read policy on ministry_profiles and ministry_profile_fields, and those definers keep restoring it.
CREATE FUNCTION public.church_referral_counterpart_name(p_tenant uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT nullif(left(trim(f.value #>> '{}'), 150), '')
    FROM public.ministry_profiles p JOIN public.ministry_profile_fields f USING (tenant_id)
    WHERE p.tenant_id = p_tenant AND p.published AND f.field = 'name' AND f.visibility = 'public'
$$;--> statement-breakpoint
-- Called only from the referral definers (as their owner); never by the app or the worker directly.
REVOKE ALL ON FUNCTION public.church_referral_counterpart_name(uuid) FROM PUBLIC, harvest_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN
    REVOKE ALL ON FUNCTION public.church_referral_counterpart_name(uuid) FROM harvest_worker;
  END IF;
END $$;--> statement-breakpoint
-- The inbox names the sending church; the sent list names the receiving church.
DO $$
DECLARE patch record; definition text := pg_get_functiondef('public.church_referral_list(uuid,text,timestamptz,uuid)'::regprocedure);
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ($old$jsonb_agg(public.church_referral_status(q.referral) ORDER BY$old$,
     $new$jsonb_agg(public.church_referral_status(q.referral) || jsonb_build_object('counterpartName',
      public.church_referral_counterpart_name(CASE WHEN p_side = 'inbox' THEN (q.referral).sending_tenant ELSE (q.referral).receiving_tenant END)) ORDER BY$new$)
  ) AS p(anchor, replacement) LOOP
    IF length(definition) - length(replace(definition, patch.anchor, '')) <> length(patch.anchor) THEN
      RAISE EXCEPTION 'church_referral_list: expected one occurrence of %', patch.anchor;
    END IF;
    definition := replace(definition, patch.anchor, patch.replacement);
  END LOOP;
  EXECUTE definition;
END $$;--> statement-breakpoint
-- The liaison's detail read (the audited disclosure) names the sending church. The CRM acceptance path is unchanged.
DO $$
DECLARE patch record; definition text := pg_get_functiondef('public.church_referral_action(uuid,uuid,text,integer,boolean)'::regprocedure);
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ($old$'bindingTenant', r.receiving_tenant); EXIT operation;
    END IF;
    IF p_action = 'spam' THEN$old$,
     $new$'bindingTenant', r.receiving_tenant,
        'counterpartName', public.church_referral_counterpart_name(r.sending_tenant)); EXIT operation;
    END IF;
    IF p_action = 'spam' THEN$new$)
  ) AS p(anchor, replacement) LOOP
    IF length(definition) - length(replace(definition, patch.anchor, '')) <> length(patch.anchor) THEN
      RAISE EXCEPTION 'church_referral_action: expected one occurrence of %', patch.anchor;
    END IF;
    definition := replace(definition, patch.anchor, patch.replacement);
  END LOOP;
  EXECUTE definition;
END $$;
