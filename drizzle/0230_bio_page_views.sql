CREATE TABLE "bio_page_views" (
	"tenant_id" uuid NOT NULL,
	"page_id" uuid NOT NULL,
	"day" date NOT NULL,
	"views" integer NOT NULL,
	CONSTRAINT "bio_page_views_tenant_id_page_id_day_pk" PRIMARY KEY("tenant_id","page_id","day"),
	CONSTRAINT "bio_page_views_count" CHECK ("bio_page_views"."views" > 0)
);
--> statement-breakpoint
ALTER TABLE "bio_page_views" ADD CONSTRAINT "bio_page_views_tenant_id_page_id_bio_pages_tenant_id_id_fk" FOREIGN KEY ("tenant_id","page_id") REFERENCES "public"."bio_pages"("tenant_id","id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE public.bio_page_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bio_page_views FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.bio_page_views FROM PUBLIC, harvest_app;
GRANT SELECT ON public.bio_page_views TO harvest_app;
--> statement-breakpoint
-- Match the existing click stats policy, including delegated Bio access.
CREATE POLICY bio_page_views_manage ON public.bio_page_views FOR SELECT TO harvest_app USING (
  tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
  AND EXISTS (SELECT FROM public.workspace_members m
    WHERE m.tenant_id = bio_page_views.tenant_id AND m.user_id = nullif(current_setting('app.user_id', true), '')
      AND public.bio_role_can(public.access_role(m.tenant_id, m.user_id, 'website', m.role_id)))
);
--> statement-breakpoint
DO $$
BEGIN
  EXECUTE format($policy$CREATE POLICY bio_page_views_record ON public.bio_page_views TO %I
    USING (tenant_id = nullif(current_setting('app.bio_tenant', true), '')::uuid)
    WITH CHECK (tenant_id = nullif(current_setting('app.bio_tenant', true), '')::uuid)$policy$, current_user);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.bio_record_view(p_handle text, p_visitor text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb; page public.bio_pages; result text := 'not_found';
  moment timestamptz := clock_timestamp();
  minute_start timestamptz := date_trunc('minute', moment);
BEGIN
  IF public.valid_bio_handle(p_handle) IS NOT TRUE OR p_visitor IS NULL OR p_visitor !~ '^[a-f0-9]{64}$' THEN RETURN result; END IF;
  prior := public.bio_scope_clear(false);
  PERFORM set_config('app.bio_handle', p_handle, true);
  SELECT * INTO page FROM public.bio_pages WHERE handle = p_handle AND status = 'published';
  IF FOUND THEN
    PERFORM set_config('app.bio_tenant', page.tenant_id::text, true);
    DELETE FROM public.bio_quotas WHERE minute < minute_start - interval '2 minutes';
    -- Use the click counter's existing minute buckets so a page view creates no additional visitor key.
    IF public.bio_charge('click:' || p_visitor || ':' || page.id, 60, minute_start)
      AND public.bio_charge('click:' || page.id, 600, minute_start) THEN
      INSERT INTO public.bio_page_views (tenant_id, page_id, day, views)
      VALUES (page.tenant_id, page.id, (moment AT TIME ZONE 'UTC')::date, 1)
      ON CONFLICT (tenant_id, page_id, day) DO UPDATE SET views = public.bio_page_views.views + 1;
      result := 'ok';
    ELSE
      result := 'limited';
    END IF;
  END IF;
  PERFORM public.bio_scope_restore(prior);
  RETURN result;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.bio_record_view(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bio_record_view(text, text) TO harvest_app;
