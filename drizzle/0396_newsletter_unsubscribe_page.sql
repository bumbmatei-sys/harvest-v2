ALTER TABLE "newsletter_preference_tokens" ADD COLUMN "email_hint" text;--> statement-breakpoint
-- The masked address comes from the transaction that issues the link (the only place that holds the address); nothing else is kept.
CREATE FUNCTION public.newsletter_preference_hint() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  NEW.email_hint := left(nullif(current_setting('app.newsletter_hint', true), ''), 260);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.newsletter_preference_hint() FROM PUBLIC, harvest_app;
--> statement-breakpoint
CREATE TRIGGER newsletter_preference_hint BEFORE INSERT ON public.newsletter_preference_tokens FOR EACH ROW EXECUTE FUNCTION public.newsletter_preference_hint();
--> statement-breakpoint
-- What the confirm page of an unsubscribe link may show the person holding it. It changes nothing and does not use the link up.
CREATE FUNCTION public.newsletter_preference_view(p_nonce text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := coalesce(current_setting('app.tenant_id', true), ''); previous_public text := coalesce(current_setting('app.nl02_tenant', true), '');
  previous_private text := coalesce(current_setting('app.nl02_private', true), ''); token public.newsletter_preference_tokens; result jsonb;
  previous_bio text := coalesce(current_setting('app.bio_tenant', true), ''); previous_forms text := coalesce(current_setting('app.crm_forms_tenant', true), '');
BEGIN
  IF coalesce(p_nonce, '') !~ '^[A-Za-z0-9_-]{43}$' THEN RETURN NULL; END IF;
  PERFORM set_config('app.nl02_private', 'on', true);
  SELECT * INTO token FROM public.newsletter_preference_tokens WHERE token_hash = public.nl02_hash(p_nonce) AND expires_at > clock_timestamp();
  IF FOUND THEN
    PERFORM set_config('app.tenant_id', token.tenant_id::text, true);
    PERFORM set_config('app.nl02_tenant', token.tenant_id::text, true);
    -- The public page and the published forms have their own row switches (0094, 0076).
    PERFORM set_config('app.bio_tenant', token.tenant_id::text, true);
    PERFORM set_config('app.crm_forms_tenant', token.tenant_id::text, true);
    SELECT jsonb_build_object('scope', token.scope, 'hint', token.email_hint, 'ministry', w.name,
      'list', (SELECT l.name FROM public.newsletter_lists l WHERE l.tenant_id = token.tenant_id AND l.id = token.list_id),
      'handle', (SELECT b.handle FROM public.bio_pages b WHERE b.tenant_id = token.tenant_id AND b.status = 'published' ORDER BY b.published_at LIMIT 1),
      -- "Subscribe again" goes through a published sign-up form for this list, with its normal confirmation.
      'signup', (SELECT a.slug FROM public.crm_form_addresses a JOIN public.crm_form_publications p
          ON p.tenant_id = a.tenant_id AND p.form_id = a.form_id AND p.version_id = a.version_id
        WHERE a.tenant_id = token.tenant_id AND p.definition -> 'newsletter' -> 'listIds' ? token.list_id::text ORDER BY p.published_at DESC LIMIT 1))
      INTO result FROM public.workspaces w WHERE w.tenant_id = token.tenant_id;
  END IF;
  PERFORM set_config('app.nl02_private', previous_private, true);
  PERFORM set_config('app.tenant_id', previous, true);
  PERFORM set_config('app.nl02_tenant', previous_public, true);
  PERFORM set_config('app.bio_tenant', previous_bio, true);
  PERFORM set_config('app.crm_forms_tenant', previous_forms, true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.newsletter_preference_view(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.newsletter_preference_view(text) TO harvest_app;
--> statement-breakpoint
-- A list link may also stop everything from that ministry ("Everything from …"). Only the live body's selection is changed.
DO $patch$
DECLARE patch record; definition text;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ($a$WHERE token_hash=public.nl02_hash(p_nonce) AND scope=p_scope AND expires_at>clock_timestamp();$a$,
     $b$WHERE token_hash=public.nl02_hash(p_nonce) AND (scope=p_scope OR (p_scope='all' AND scope='list')) AND expires_at>clock_timestamp();$b$),
    ($a$  PERFORM set_config('app.tenant_id',token.tenant_id::text,true);$a$,
     $b$  IF p_scope='all' THEN token.scope:='all'; token.list_id:=NULL; END IF;
  PERFORM set_config('app.tenant_id',token.tenant_id::text,true);$b$)
  ) AS patches(anchor, replacement) LOOP
    definition := pg_catalog.pg_get_functiondef('public.nl02_apply_unsubscribe(text,text)'::regprocedure);
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, patch.anchor, '')) <> pg_catalog.length(patch.anchor) THEN
      RAISE EXCEPTION 'expected one "%" in nl02_apply_unsubscribe', patch.anchor;
    END IF;
    EXECUTE pg_catalog.replace(definition, patch.anchor, patch.replacement);
  END LOOP;
END
$patch$;
