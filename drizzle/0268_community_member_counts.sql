ALTER TABLE "communities" ADD COLUMN "member_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "communities" ADD CONSTRAINT "community_member_count" CHECK ("communities"."member_count" >= 0);--> statement-breakpoint
-- Active member count per community, kept by a trigger so a list or detail read gets it from the row itself (no per-community count query).
-- Only memberships with status 'active' count. The column is an aggregate on the community row: whoever may read the community row reads the
-- count, and nobody gains a new view of who the members are. The application never writes it.
--
-- The trigger is a definer because the person whose membership changes usually cannot update the community row. Its owner runs under FORCE
-- row security, so it reaches exactly one community through its own flag, keyed on the tenant and the community, and restores the flag
-- before it returns (the 0190 discover_member_count pattern).
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY member_count_read ON public.communities FOR SELECT TO %I
    USING (tenant_id::text || '/' || id::text = nullif(current_setting('app.community_member_count', true), ''))$p$, current_user);
  EXECUTE format($p$CREATE POLICY member_count_write ON public.communities FOR UPDATE TO %I
    USING (tenant_id::text || '/' || id::text = nullif(current_setting('app.community_member_count', true), ''))
    WITH CHECK (tenant_id::text || '/' || id::text = nullif(current_setting('app.community_member_count', true), ''))$p$, current_user);
END $$;--> statement-breakpoint
CREATE FUNCTION public.community_member_count_sync() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE previous text := current_setting('app.community_member_count', true); was_active boolean := false; now_active boolean := false;
BEGIN
  IF TG_OP <> 'INSERT' THEN was_active := OLD.status = 'active'; END IF;
  IF TG_OP <> 'DELETE' THEN now_active := NEW.status = 'active'; END IF;
  IF TG_OP = 'UPDATE' AND was_active = now_active AND (OLD.tenant_id, OLD.community_id) = (NEW.tenant_id, NEW.community_id) THEN RETURN NULL; END IF;
  IF was_active THEN
    PERFORM set_config('app.community_member_count', OLD.tenant_id::text || '/' || OLD.community_id::text, true);
    UPDATE public.communities SET member_count = member_count - 1 WHERE tenant_id = OLD.tenant_id AND id = OLD.community_id;
  END IF;
  IF now_active THEN
    PERFORM set_config('app.community_member_count', NEW.tenant_id::text || '/' || NEW.community_id::text, true);
    UPDATE public.communities SET member_count = member_count + 1 WHERE tenant_id = NEW.tenant_id AND id = NEW.community_id;
  END IF;
  PERFORM set_config('app.community_member_count', coalesce(previous, ''), true);
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_member_count_sync() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER community_member_count_sync AFTER INSERT OR UPDATE OF status, tenant_id, community_id OR DELETE ON public.community_memberships
  FOR EACH ROW EXECUTE FUNCTION public.community_member_count_sync();--> statement-breakpoint
-- Backfill the existing communities in one statement. Both tables run under FORCE row security, which hides every row from the owner, so two
-- read-and-update policies open them for this block only and are dropped before it ends (the 0190 backfill pattern). The other update
-- triggers on communities act only on chat settings, status, slug, picture, cover or posting changes, which this does not make.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY member_count_backfill ON public.communities FOR ALL TO %I USING (true) WITH CHECK (true)$p$, current_user);
  EXECUTE format($p$CREATE POLICY member_count_backfill ON public.community_memberships FOR SELECT TO %I USING (true)$p$, current_user);
  UPDATE public.communities c SET member_count = m.n
    FROM (SELECT tenant_id, community_id, count(*)::integer AS n FROM public.community_memberships WHERE status = 'active' GROUP BY tenant_id, community_id) m
    WHERE c.tenant_id = m.tenant_id AND c.id = m.community_id;
  DROP POLICY member_count_backfill ON public.communities;
  DROP POLICY member_count_backfill ON public.community_memberships;
END $$;--> statement-breakpoint
-- The owner-role policies above read app.community_member_count, so every scope reset that clears the definer flags must clear it too
-- (the 0261 pattern): blog_scope_clear, account_self_reset and community_definer_reset. The anchor must match exactly once in each definition.
DO $reset$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.photo_owner') || ',';
  addition constant text := quote_literal('app.community_member_count') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_catalog.pg_get_functiondef(signature::regprocedure);
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, anchor, '')) <> pg_catalog.length(anchor) THEN
      RAISE EXCEPTION 'expected one photo_owner anchor in %', signature;
    END IF;
    EXECUTE pg_catalog.replace(definition, anchor, anchor || addition);
  END LOOP;
END
$reset$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.blog_scope_clear() FROM PUBLIC, harvest_app;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.account_self_reset() FROM PUBLIC, harvest_app;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.community_definer_reset() FROM PUBLIC, harvest_app;
