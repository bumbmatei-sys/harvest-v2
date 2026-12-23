CREATE TABLE "home_churches" (
	"user_id" text PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "home_churches" ADD CONSTRAINT "home_churches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_churches" ADD CONSTRAINT "home_churches_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "home_churches_tenant_idx" ON "home_churches" USING btree ("tenant_id");
--> statement-breakpoint
-- A person's home church (U06). Private: only the person reads or removes their row, the church is told nothing, and nothing else (contact,
-- membership, newsletter, count) is created. It can only be a church that is listed now, or one the person already belongs to.
DO $$
DECLARE item record; original text; patched text; anchor text := '''app.community_stats_write''';
  replacement text := anchor || ',''app.home_church''';
  definition text; reading constant text := $r$current_setting('app.home_church', true) = 'on'$r$;
  actor constant text := $a$nullif(current_setting('app.user_id', true), '')$a$;
  here constant text := $h$tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid$h$;
BEGIN
  FOR item IN SELECT unnest(ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()']) AS signature LOOP
    original := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(original, anchor, replacement);
    IF pg_catalog.length(patched) - pg_catalog.length(original) <> pg_catalog.length(replacement) - pg_catalog.length(anchor) THEN
      RAISE EXCEPTION 'Expected one reset insertion point in %', item.signature;
    END IF;
    EXECUTE patched;
  END LOOP;

  ALTER TABLE public.home_churches ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.home_churches FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON public.home_churches FROM PUBLIC, harvest_app;
  GRANT SELECT, DELETE ON public.home_churches TO harvest_app;
  EXECUTE format('CREATE POLICY own_home_church ON public.home_churches TO harvest_app, %I USING (user_id = %s) WITH CHECK (user_id = %s)', current_user, actor, actor);
  EXECUTE format('CREATE POLICY home_church_workspace ON public.workspaces FOR SELECT TO %I USING (%s AND %s)', current_user, reading, here);
  EXECUTE format('CREATE POLICY home_church_member ON public.workspace_members FOR SELECT TO %I USING (%s AND user_id = %s)', current_user, reading, actor);
  EXECUTE format('CREATE POLICY home_church_community ON public.community_memberships FOR SELECT TO %I USING (%s AND user_id = %s)', current_user, reading, actor);
  EXECUTE format('CREATE POLICY home_church_profile ON public.ministry_profiles FOR SELECT TO %I USING (%s AND %s)', current_user, reading, here);
  EXECUTE format('CREATE POLICY home_church_fields ON public.ministry_profile_fields FOR SELECT TO %I USING (%s AND visibility = ''public'' AND %s)', current_user, reading, here);
  EXECUTE format('CREATE POLICY home_church_locations ON public.ministry_locations FOR SELECT TO %I USING (%s AND visibility = ''public'' AND %s)', current_user, reading, here);

  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'churchFollows',$p$, $p$SELECT 'homeChurch', coalesce(jsonb_agg(to_jsonb(h) - 'user_id'),'[]') FROM public.home_churches h WHERE h.user_id = actor
    UNION ALL SELECT 'churchFollows',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing home church export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := replace(definition, 'DELETE FROM public.church_follows WHERE user_id = actor;', $p$DELETE FROM public.home_churches WHERE user_id = actor;
  DELETE FROM public.church_follows WHERE user_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing home church deletion anchor'; END IF;
  EXECUTE patched;
END $$;
--> statement-breakpoint
-- A church's page for the signed-in person, or null: when it is listed in the directory, is their home church, or they belong to it.
-- Only public profile values of a published page; an unpublished church keeps its name alone.
CREATE FUNCTION public.church_page(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); prior text := current_setting('app.tenant_id', true);
  listed boolean; home boolean; belongs boolean; published boolean; ministry text; result jsonb;
BEGIN
  IF actor IS NULL OR p_tenant IS NULL THEN RETURN NULL; END IF;
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM set_config('app.user_id', actor, true);
  PERFORM set_config('app.church_directory_read', 'on', true);
  listed := public.church_directory_card(p_tenant) IS NOT NULL;
  PERFORM set_config('app.church_directory_read', '', true);
  PERFORM set_config('app.home_church', 'on', true);
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  home := EXISTS (SELECT FROM public.home_churches h WHERE h.user_id = actor AND h.tenant_id = p_tenant);
  -- On the team, or an active member of one of its communities.
  belongs := EXISTS (SELECT FROM public.workspaces w WHERE w.tenant_id = p_tenant AND w.audience = 'church')
    AND (EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor)
      OR EXISTS (SELECT FROM public.community_memberships c WHERE c.tenant_id = p_tenant AND c.user_id = actor AND c.status = 'active'));
  IF listed OR home OR belongs THEN
    SELECT p.published INTO published FROM public.ministry_profiles p WHERE p.tenant_id = p_tenant;
    published := coalesce(published, false);
    SELECT f.value #>> '{}' INTO ministry FROM public.ministry_profile_fields f WHERE f.tenant_id = p_tenant AND f.field = 'name' AND f.visibility = 'public';
    SELECT jsonb_build_object('ministryId', p_tenant, 'name', coalesce(ministry, w.name), 'listed', listed, 'home', home, 'belongs', belongs,
      'hasLogo', published AND EXISTS (SELECT FROM public.ministry_profile_fields f WHERE f.tenant_id = p_tenant AND f.field = 'logo' AND f.visibility = 'public'),
      'fields', CASE WHEN published THEN coalesce((SELECT jsonb_object_agg(f.field, f.value) FROM public.ministry_profile_fields f
        WHERE f.tenant_id = p_tenant AND f.visibility = 'public' AND f.field IN ('description','tradition','website','email','phone','socialLinks','serviceTimes')), '{}') ELSE '{}' END,
      'locations', CASE WHEN published THEN coalesce((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'address1', l.address1, 'address2', l.address2,
        'city', l.city, 'region', l.region, 'postalCode', l.postal_code, 'country', l.country, 'serviceTimes', l.service_times) ORDER BY l.is_primary DESC, l.name, l.id)
        FROM public.ministry_locations l WHERE l.tenant_id = p_tenant AND l.visibility = 'public'), '[]') ELSE '[]' END)
    INTO result FROM public.workspaces w WHERE w.tenant_id = p_tenant;
  END IF;
  PERFORM set_config('app.home_church', '', true);
  PERFORM set_config('app.tenant_id', coalesce(prior, ''), true);
  RETURN result;
END $$;
--> statement-breakpoint
-- Choose (or change) the home church: only one that is listed now or that the person belongs to.
CREATE FUNCTION public.home_church_set(p_tenant uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); page jsonb;
BEGIN
  -- The account row first, the one account deletion holds (0272): a choice that waited for the deletion must not be written back.
  IF actor IS NULL OR NOT public.account_lock_present(actor) THEN RETURN false; END IF;
  page := public.church_page(p_tenant);
  IF page IS NULL OR NOT ((page->>'listed')::boolean OR (page->>'belongs')::boolean OR (page->>'home')::boolean) THEN RETURN false; END IF;
  INSERT INTO public.home_churches (user_id, tenant_id) VALUES (actor, p_tenant)
    ON CONFLICT (user_id) DO UPDATE SET tenant_id = excluded.tenant_id, created_at = now();
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.church_page(uuid), public.home_church_set(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.church_page(uuid), public.home_church_set(uuid) TO harvest_app;
--> statement-breakpoint
-- A choice that waited for an account deletion is not written back (the guard of 0282).
SELECT public.account_guard_table('public.home_churches', 'user_id');
