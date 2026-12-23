CREATE TABLE "public_address_holds" (
	"hash" text PRIMARY KEY NOT NULL,
	"until" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "public_addresses" (
	"handle" text PRIMARY KEY NOT NULL,
	"skeleton" text NOT NULL,
	"tenant_id" uuid,
	"user_id" text,
	"bio" boolean DEFAULT false NOT NULL,
	"blog" boolean DEFAULT false NOT NULL,
	"shared_blog_tenant_id" uuid,
	"locked" boolean DEFAULT false NOT NULL,
	"web_confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "public_addresses_owner" CHECK ("public_addresses"."tenant_id" is null or "public_addresses"."user_id" is null)
);
--> statement-breakpoint
ALTER TABLE "bio_pages" ADD COLUMN "visibility" text DEFAULT 'public' NOT NULL;--> statement-breakpoint
ALTER TABLE "public_addresses" ADD CONSTRAINT "public_addresses_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_addresses" ADD CONSTRAINT "public_addresses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_addresses" ADD CONSTRAINT "public_addresses_shared_blog_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("shared_blog_tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "public_address_holds_until_idx" ON "public_address_holds" USING btree ("until");--> statement-breakpoint
CREATE INDEX "public_addresses_skeleton_idx" ON "public_addresses" USING btree ("skeleton");--> statement-breakpoint
CREATE INDEX "public_addresses_tenant_idx" ON "public_addresses" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "public_addresses_user_uq" ON "public_addresses" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "bio_pages" ADD CONSTRAINT "bio_pages_visibility" CHECK ("bio_pages"."visibility" in ('public','unlisted'));
--> statement-breakpoint
GRANT UPDATE (visibility) ON public.bio_pages TO harvest_app;
--> statement-breakpoint
-- Only the database writes the registry: the app has no grant, and the definers and triggers below run as the migration owner.
DO $$ BEGIN
  ALTER TABLE public.public_addresses ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.public_addresses FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON public.public_addresses FROM PUBLIC, harvest_app;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN REVOKE ALL ON public.public_addresses FROM harvest_worker; END IF;
  -- Open only while one of the functions below has set the flag (each clears it before returning), and to a person for their own row (export
  -- and deletion).
  EXECUTE format($p$CREATE POLICY address_owner ON public.public_addresses TO %I
    USING (current_setting('app.address_registry', true) = 'on' OR user_id = nullif(current_setting('app.user_id', true), ''))
    WITH CHECK (current_setting('app.address_registry', true) = 'on' OR user_id = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
END $$;
--> statement-breakpoint
-- The registry's flag is cleared with the other definer flags, so it never survives into another function.
DO $$
DECLARE item record; original text; patched text; anchor text := '''app.community_stats_write''';
  replacement text := anchor || ',''app.address_registry''';
BEGIN
  FOR item IN SELECT unnest(ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()']) AS signature LOOP
    original := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(original, anchor, replacement);
    IF pg_catalog.length(patched) - pg_catalog.length(original) <> pg_catalog.length(replacement) - pg_catalog.length(anchor) THEN
      RAISE EXCEPTION 'Expected one reset insertion point in %', item.signature;
    END IF;
    EXECUTE patched;
  END LOOP;
END $$;
--> statement-breakpoint
-- Deleted people's addresses are held for a while: a hash and an end date, nothing else.
DO $$ BEGIN
  ALTER TABLE public.public_address_holds ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.public_address_holds FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON public.public_address_holds FROM PUBLIC, harvest_app;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN REVOKE ALL ON public.public_address_holds FROM harvest_worker; END IF;
  EXECUTE format($p$CREATE POLICY address_owner ON public.public_address_holds TO %I
    USING (current_setting('app.address_registry', true) = 'on') WITH CHECK (current_setting('app.address_registry', true) = 'on')$p$, current_user);
  EXECUTE format($p$CREATE POLICY address_hold_retention ON public.public_address_holds TO %I
    USING (session_user = 'harvest_worker' AND current_setting('app.retention_jobs', true) = 'on') WITH CHECK (false)$p$, current_user);
END $$;
--> statement-breakpoint
-- Characters that read alike are folded: two owners may not hold addresses that differ only in them.
CREATE FUNCTION public.public_address_skeleton(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT replace(replace(translate(value, '01-', 'ol'), 'rn', 'm'), 'vv', 'w')
$$;
--> statement-breakpoint
-- Null when this owner may have the address, else why not. Names that could pass for Harvest or for its staff are never given out.
CREATE FUNCTION public.public_address_problem(p_handle text, p_tenant uuid, p_user text) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE found_row public.public_addresses; folded text := public.public_address_skeleton(p_handle);
BEGIN
  IF public.valid_bio_handle(p_handle) IS NOT TRUE THEN RETURN 'invalid'; END IF;
  SELECT * INTO found_row FROM public.public_addresses WHERE handle = p_handle;
  IF FOUND THEN
    IF (found_row.tenant_id, found_row.user_id) IS NOT DISTINCT FROM (p_tenant, p_user) THEN RETURN NULL; END IF;
    RETURN 'taken';
  END IF;
  -- The reserved words of valid_bio_handle are refused exactly there; here their look-alikes are too, with the names of Harvest's staff.
  IF EXISTS (SELECT FROM unnest(ARRAY['abuse','billing','donate','giving','harvest-admin','harvest-help','harvest-official','harvest-staff',
      'harvest-support','harvest-team','harvestapp','harvestos','legal','moderator','official','payments','privacy','root','security','staff','system',
      'team','theharvest','theharvestos','harvests','theharvests','verified','verify',
      'account','admin','api','app','assets','auth','bio','click','communities','connect','discover','edit','harvest','health','help','link','links',
      'login','message','messages','new','newsletter','photo','preview','profile','resources','settings','sign-in','subscribe','support','workspace',
      'workspaces','www']) AS protected(name) WHERE public.public_address_skeleton(protected.name) = folded) THEN RETURN 'reserved'; END IF;
  IF EXISTS (SELECT FROM unnest(ARRAY['harvest-admin','harvest-help','harvest-official','harvest-staff','harvest-support','harvest-team',
      'harvestapp','harvestos']) AS own(name) WHERE strpos(folded, public.public_address_skeleton(own.name)) > 0) THEN RETURN 'reserved'; END IF;
  IF EXISTS (SELECT FROM public.public_address_holds WHERE hash = encode(sha256(convert_to(folded, 'UTF8')), 'hex') AND until > now()) THEN RETURN 'taken'; END IF;
  IF EXISTS (SELECT FROM public.public_addresses WHERE skeleton = folded AND (tenant_id, user_id) IS DISTINCT FROM (p_tenant, p_user)) THEN RETURN 'similar'; END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.public_address_claim(p_handle text, p_tenant uuid, p_user text, p_bio boolean, p_blog boolean) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- Two owners claiming look-alike addresses at once wait for each other here.
  PERFORM pg_advisory_xact_lock(hashtextextended('public_address:' || public.public_address_skeleton(p_handle), 0));
  IF public.public_address_problem(p_handle, p_tenant, p_user) IN ('taken', 'similar', 'reserved') THEN
    RAISE EXCEPTION 'public address is not available' USING ERRCODE = '23505', CONSTRAINT = 'public_address_taken';
  END IF;
  INSERT INTO public.public_addresses AS a (handle, skeleton, tenant_id, user_id, bio, blog)
  VALUES (p_handle, public.public_address_skeleton(p_handle), p_tenant, p_user, p_bio, p_blog)
  ON CONFLICT (handle) DO UPDATE SET bio = a.bio OR excluded.bio, blog = a.blog OR excluded.blog;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.public_address_release(p_handle text, p_tenant uuid, p_bio boolean, p_blog boolean) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- Another ministry's blog that held the same address before the registry (see the backfill) stops sharing it when it leaves.
  IF p_blog THEN UPDATE public.public_addresses SET shared_blog_tenant_id = NULL WHERE handle = p_handle AND shared_blog_tenant_id = p_tenant; END IF;
  UPDATE public.public_addresses SET bio = bio AND NOT p_bio, blog = blog AND NOT p_blog WHERE handle = p_handle AND tenant_id = p_tenant;
  -- Such a blog is live at this address: it becomes the holder rather than the address becoming free.
  UPDATE public.public_addresses SET tenant_id = shared_blog_tenant_id, shared_blog_tenant_id = NULL, blog = true
    WHERE handle = p_handle AND tenant_id = p_tenant AND NOT bio AND NOT blog AND shared_blog_tenant_id IS NOT NULL;
  DELETE FROM public.public_addresses WHERE handle = p_handle AND tenant_id = p_tenant AND NOT bio AND NOT blog;
END $$;
REVOKE ALL ON FUNCTION public.public_address_problem(text, uuid, text), public.public_address_claim(text, uuid, text, boolean, boolean),
  public.public_address_release(text, uuid, boolean, boolean) FROM PUBLIC, harvest_app;
--> statement-breakpoint
-- A page deleted after its address was published keeps the address: links already shared must not start opening someone else's page.
CREATE FUNCTION public.address_of_bio_page() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM set_config('app.address_registry', 'on', true);
  IF TG_OP = 'DELETE' THEN
    IF NOT OLD.handle_locked THEN PERFORM public.public_address_release(OLD.handle, OLD.tenant_id, true, false); END IF;
    PERFORM set_config('app.address_registry', '', true); RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN PERFORM public.public_address_release(OLD.handle, OLD.tenant_id, true, false); END IF;
  PERFORM public.public_address_claim(NEW.handle, NEW.tenant_id, NULL, true, false);
  PERFORM set_config('app.address_registry', '', true); RETURN NEW;
END $$;
CREATE TRIGGER public_address_insert_delete AFTER INSERT OR DELETE ON public.bio_pages FOR EACH ROW EXECUTE FUNCTION public.address_of_bio_page();
CREATE TRIGGER public_address_change AFTER UPDATE OF handle ON public.bio_pages FOR EACH ROW
  WHEN (OLD.handle IS DISTINCT FROM NEW.handle) EXECUTE FUNCTION public.address_of_bio_page();
--> statement-breakpoint
CREATE FUNCTION public.address_of_blog() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM set_config('app.address_registry', 'on', true);
  IF TG_OP = 'DELETE' THEN
    IF OLD.first_published_at IS NULL THEN PERFORM public.public_address_release(OLD.handle, OLD.tenant_id, false, true); END IF;
    PERFORM set_config('app.address_registry', '', true); RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN PERFORM public.public_address_release(OLD.handle, OLD.tenant_id, false, true); END IF;
  PERFORM public.public_address_claim(NEW.handle, NEW.tenant_id, NULL, false, true);
  PERFORM set_config('app.address_registry', '', true); RETURN NEW;
END $$;
CREATE TRIGGER public_address_insert_delete AFTER INSERT OR DELETE ON public.blog_settings FOR EACH ROW EXECUTE FUNCTION public.address_of_blog();
CREATE TRIGGER public_address_change AFTER UPDATE OF handle ON public.blog_settings FOR EACH ROW
  WHEN (OLD.handle IS DISTINCT FROM NEW.handle) EXECUTE FUNCTION public.address_of_blog();
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.address_of_bio_page(), public.address_of_blog() FROM PUBLIC, harvest_app;
--> statement-breakpoint
-- The existing check, used to save, to check while typing and to suggest a free address, now asks the registry too.
CREATE OR REPLACE FUNCTION public.bio_handle_taken_scoped(p_handle text, p_tenant uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM set_config('app.address_registry', 'on', true);
  IF public.valid_bio_handle(p_handle) IS NOT TRUE THEN PERFORM set_config('app.address_registry', '', true); RETURN false; END IF;
  IF public.public_address_problem(p_handle, p_tenant, NULL) IS NOT NULL THEN PERFORM set_config('app.address_registry', '', true); RETURN true; END IF;
  PERFORM set_config('app.bio_handle', p_handle, true);
  PERFORM set_config('app.address_registry', '', true); RETURN EXISTS (SELECT FROM public.bio_pages WHERE handle = p_handle AND tenant_id IS DISTINCT FROM p_tenant);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.bio_public_visibility(p_handle text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.bio_scope_clear(false); result text;
BEGIN
  PERFORM set_config('app.bio_handle', p_handle, true);
  SELECT visibility INTO result FROM public.bio_pages WHERE handle = p_handle AND status = 'published';
  PERFORM public.bio_scope_restore(prior);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.bio_public_visibility(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bio_public_visibility(text) TO harvest_app;
--> statement-breakpoint
-- An unlisted page is in no directory: opting in is refused, and unlisting a page opts it out.
CREATE FUNCTION public.directory_refuses_unlisted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb := public.bio_scope_clear(true); unlisted boolean;
BEGIN
  PERFORM set_config('app.bio_tenant', NEW.tenant_id::text, true);
  SELECT EXISTS (SELECT FROM public.bio_pages WHERE tenant_id = NEW.tenant_id AND visibility = 'unlisted') INTO unlisted;
  PERFORM public.bio_scope_restore(prior);
  IF unlisted THEN RAISE EXCEPTION 'an unlisted page cannot be listed' USING ERRCODE = '23514', CONSTRAINT = 'directory_page_unlisted'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER directory_refuses_unlisted BEFORE INSERT OR UPDATE OF opted_in ON public.church_directory_entries
  FOR EACH ROW WHEN (NEW.opted_in) EXECUTE FUNCTION public.directory_refuses_unlisted();
--> statement-breakpoint
CREATE FUNCTION public.unlisted_leaves_directory() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.access_tenant', true);
BEGIN
  PERFORM set_config('app.access_tenant', NEW.tenant_id::text, true);
  UPDATE public.church_directory_entries SET opted_in = false WHERE tenant_id = NEW.tenant_id AND opted_in;
  PERFORM set_config('app.access_tenant', coalesce(prior, ''), true);
  RETURN NULL;
END $$;
CREATE TRIGGER unlisted_leaves_directory AFTER UPDATE OF visibility ON public.bio_pages FOR EACH ROW
  WHEN (NEW.visibility = 'unlisted') EXECUTE FUNCTION public.unlisted_leaves_directory();
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.directory_refuses_unlisted(), public.unlisted_leaves_directory() FROM PUBLIC, harvest_app;
--> statement-breakpoint
-- A person's address. It belongs to the opt-in minister profile (adults only): an account alone has no public page.
CREATE FUNCTION public.person_address_get() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM set_config('app.address_registry', 'on', true);
  SELECT jsonb_build_object('handle', handle, 'locked', locked, 'webPage', web_confirmed_at IS NOT NULL) INTO result
    FROM public.public_addresses WHERE user_id = nullif(current_setting('app.user_id', true), '');
  PERFORM set_config('app.address_registry', '', true); RETURN coalesce(result, jsonb_build_object('handle', NULL, 'locked', false, 'webPage', false));
END $$;
--> statement-breakpoint
CREATE FUNCTION public.person_address_set(p_handle text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); current_row public.public_addresses; problem text;
BEGIN
  PERFORM set_config('app.address_registry', 'on', true);
  IF actor IS NULL OR NOT public.account_lock_present(actor) THEN PERFORM set_config('app.address_registry', '', true); RETURN 'no_profile'; END IF;
  PERFORM 1 FROM public.minister_profiles
    WHERE user_id = actor AND adult_confirmed_at IS NOT NULL AND suspended_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN PERFORM set_config('app.address_registry', '', true); RETURN 'no_profile'; END IF;
  SELECT * INTO current_row FROM public.public_addresses WHERE user_id = actor FOR UPDATE;
  IF current_row.handle = p_handle THEN PERFORM set_config('app.address_registry', '', true); RETURN 'ok'; END IF;
  IF current_row.locked THEN PERFORM set_config('app.address_registry', '', true); RETURN 'locked'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('public_address:' || public.public_address_skeleton(p_handle), 0));
  DELETE FROM public.public_addresses WHERE user_id = actor;
  problem := public.public_address_problem(p_handle, NULL, actor);
  IF problem IS NOT NULL THEN RAISE EXCEPTION 'public address is not available' USING ERRCODE = '23505', CONSTRAINT = 'public_address_taken'; END IF;
  INSERT INTO public.public_addresses (handle, skeleton, user_id) VALUES (p_handle, public.public_address_skeleton(p_handle), actor);
  PERFORM set_config('app.address_registry', '', true); RETURN 'ok';
END $$;
--> statement-breakpoint
-- The signed-in ministers directory promised "public" means signed-in people. A page on the open web is more, so it has its own switch, off until
-- the person turns it on. From then on the address is fixed.
CREATE FUNCTION public.person_web_page_set(p_on boolean) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
BEGIN
  PERFORM set_config('app.address_registry', 'on', true);
  IF actor IS NULL OR p_on IS NULL OR NOT public.account_lock_present(actor) THEN PERFORM set_config('app.address_registry', '', true); RETURN 'no_profile'; END IF;
  IF p_on THEN
    PERFORM 1 FROM public.minister_profiles
      WHERE user_id = actor AND visibility = 'public' AND adult_confirmed_at IS NOT NULL AND suspended_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN PERFORM set_config('app.address_registry', '', true); RETURN 'no_profile'; END IF;
    UPDATE public.public_addresses SET web_confirmed_at = coalesce(web_confirmed_at, now()), locked = true WHERE user_id = actor;
    IF NOT FOUND THEN PERFORM set_config('app.address_registry', '', true); RETURN 'no_address'; END IF;
  ELSE
    UPDATE public.public_addresses SET web_confirmed_at = NULL WHERE user_id = actor;
  END IF;
  PERFORM set_config('app.address_registry', '', true); RETURN 'ok';
END $$;
--> statement-breakpoint
-- A profile that stops being public, or is deleted, takes the web page down with it: coming back needs the person's confirmation again.
CREATE FUNCTION public.person_web_page_off() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM set_config('app.address_registry', 'on', true);
  UPDATE public.public_addresses SET web_confirmed_at = NULL WHERE user_id = OLD.user_id AND web_confirmed_at IS NOT NULL;
  PERFORM set_config('app.address_registry', '', true); RETURN NULL;
END $$;
CREATE TRIGGER person_web_page_off AFTER UPDATE OF visibility ON public.minister_profiles FOR EACH ROW
  WHEN (NEW.visibility <> 'public') EXECUTE FUNCTION public.person_web_page_off();
CREATE TRIGGER person_web_page_gone AFTER DELETE ON public.minister_profiles FOR EACH ROW EXECUTE FUNCTION public.person_web_page_off();
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.person_web_page_off() FROM PUBLIC, harvest_app;
--> statement-breakpoint
-- Links to a deleted person's page must not open somebody else's for a while. The handle is usually their name, so only a hash is kept.
CREATE FUNCTION public.person_address_hold() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM set_config('app.address_registry', 'on', true);
  INSERT INTO public.public_address_holds (hash, until) VALUES (encode(sha256(convert_to(OLD.skeleton, 'UTF8')), 'hex'), now() + interval '90 days')
    ON CONFLICT (hash) DO UPDATE SET until = excluded.until;
  PERFORM set_config('app.address_registry', '', true); RETURN NULL;
END $$;
CREATE TRIGGER person_address_hold AFTER DELETE ON public.public_addresses FOR EACH ROW
  WHEN (OLD.user_id IS NOT NULL AND OLD.locked) EXECUTE FUNCTION public.person_address_hold();
REVOKE ALL ON FUNCTION public.person_address_hold() FROM PUBLIC, harvest_app;
--> statement-breakpoint
-- What a signed-out visitor may read of a person: the fields of the directory card, and only with the web page on and a public, unpaused,
-- adult profile Harvest has not taken down. Never a user id, an email, a phone or an exact place.
CREATE FUNCTION public.public_person(p_handle text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('app.user_id', true); person text; result jsonb;
BEGIN
  PERFORM set_config('app.address_registry', 'on', true);
  SELECT user_id INTO person FROM public.public_addresses WHERE handle = p_handle AND user_id IS NOT NULL AND web_confirmed_at IS NOT NULL;
  IF person IS NULL THEN PERFORM set_config('app.address_registry', '', true); RETURN NULL; END IF;
  PERFORM set_config('app.user_id', person, true);
  SELECT jsonb_build_object('displayName', display_name, 'roles', to_jsonb(roles), 'skills', to_jsonb(skills), 'languages', to_jsonb(languages),
      'about', about, 'experience', experience, 'country', country, 'region', region, 'travel', travel, 'online', online, 'terms', to_jsonb(terms),
      'availability', CASE WHEN availability = 'not_accepting' THEN 'not_accepting' WHEN available_until >= current_date THEN availability END,
      'availableUntil', CASE WHEN availability <> 'not_accepting' AND available_until >= current_date THEN available_until END) INTO result
    FROM public.minister_profiles
    WHERE user_id = person AND visibility = 'public' AND NOT paused AND adult_confirmed_at IS NOT NULL AND suspended_at IS NULL;
  PERFORM set_config('app.user_id', coalesce(prior, ''), true);
  PERFORM set_config('app.address_registry', '', true); RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.person_address_get(), public.person_address_set(text), public.person_web_page_set(boolean), public.public_person(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.person_address_get(), public.person_address_set(text), public.person_web_page_set(boolean), public.public_person(text) TO harvest_app;
--> statement-breakpoint
-- Addresses already in use. Where a blog holds the same address as another ministry's link in bio, the link in bio keeps it.
SELECT set_config('app.address_registry', 'on', true);
CREATE POLICY address_backfill ON public.bio_pages FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY address_backfill ON public.blog_settings FOR SELECT TO CURRENT_USER USING (true);
INSERT INTO public.public_addresses (handle, skeleton, tenant_id, bio)
  SELECT handle, public.public_address_skeleton(handle), tenant_id, true FROM public.bio_pages;
INSERT INTO public.public_addresses AS a (handle, skeleton, tenant_id, blog)
  SELECT handle, public.public_address_skeleton(handle), tenant_id, true FROM public.blog_settings
  ON CONFLICT (handle) DO UPDATE SET blog = a.blog OR a.tenant_id = excluded.tenant_id,
    shared_blog_tenant_id = CASE WHEN a.tenant_id <> excluded.tenant_id THEN excluded.tenant_id END;
DO $$ BEGIN
  RAISE NOTICE 'public addresses shared by one ministry''s link in bio and another''s blog: %',
    (SELECT count(*) FROM public.public_addresses WHERE shared_blog_tenant_id IS NOT NULL);
END $$;
DROP POLICY address_backfill ON public.bio_pages;
DROP POLICY address_backfill ON public.blog_settings;
SELECT set_config('app.address_registry', '', true);
--> statement-breakpoint
-- A person's address is in their data export and goes with their account.
DO $$ DECLARE definition text; patched text; BEGIN
  definition := pg_get_functiondef('public.account_export()'::regprocedure);
  patched := replace(definition, $p$SELECT 'personalPins',$p$, $p$SELECT 'publicAddress', coalesce(jsonb_agg(jsonb_build_object('handle', a.handle, 'createdAt', a.created_at, 'webPageSince', a.web_confirmed_at)),'[]') FROM public.public_addresses a WHERE a.user_id = actor
    UNION ALL SELECT 'personalPins',$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing address export anchor'; END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $p$DELETE FROM public.public_addresses WHERE user_id = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$p$);
  IF definition = patched THEN RAISE EXCEPTION 'missing address deletion anchor'; END IF;
  EXECUTE patched;
  -- A write that overlaps the account's deletion is skipped (0282).
  PERFORM public.account_guard_table('public.public_addresses'::regclass, 'user_id');
END $$;
--> statement-breakpoint
-- Ended holds are removed by the existing retention worker.
DO $$
DECLARE
  prior text := current_setting('app.retention_jobs', true);
  definition text := pg_get_functiondef('public.retention_rule_batch(text,integer)'::regprocedure);
  anchor constant text := $anchor$WHEN 'retention_run_logs' THEN$anchor$;
  addition constant text := $sql$WHEN 'public_address_holds' THEN
    PERFORM set_config('app.address_registry', 'on', true);
    WITH candidates AS (
      SELECT hash FROM public.public_address_holds WHERE until <= now() ORDER BY until, hash LIMIT p_limit FOR UPDATE SKIP LOCKED
    )
    DELETE FROM public.public_address_holds h USING candidates c WHERE h.hash = c.hash;
    GET DIAGNOSTICS deleted = ROW_COUNT;
    PERFORM set_config('app.address_registry', '', true);
  $sql$;
BEGIN
  IF length(definition) - length(replace(definition, anchor, '')) <> length(anchor) THEN
    RAISE EXCEPTION 'public address holds: expected one retention rule anchor';
  END IF;
  EXECUTE replace(definition, anchor, addition || anchor);
  PERFORM set_config('app.retention_jobs', 'on', true);
  INSERT INTO public.retention_rule_status(rule, interval_hours) VALUES ('public_address_holds', 24);
  PERFORM set_config('app.retention_jobs', coalesce(prior, ''), true);
END $$;
--> statement-breakpoint
-- The link-in-bio header follows Settings wherever it stores nothing (founder, 22 Dec 2026). The public reader therefore gets the public name and
-- links too, and the Settings logo and cover whenever the page has no picture of its own. Only public facts of a published profile, read live.
CREATE OR REPLACE FUNCTION public.ministry_bio_facts(p_handle text, p_image text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE prior jsonb := public.bio_scope_clear(false); b public.bio_pages; result jsonb; logo boolean; cover boolean;
BEGIN
  PERFORM set_config('app.bio_handle',p_handle,true);
  SELECT * INTO b FROM public.bio_pages WHERE handle=p_handle AND status='published';
  IF FOUND THEN
    PERFORM set_config('app.bio_tenant',b.tenant_id::text,true);
    logo := b.published_photo_file_id IS NULL AND EXISTS (SELECT FROM public.ministry_profile_fields
      WHERE tenant_id=b.tenant_id AND field='logo' AND visibility='public');
    cover := b.published_cover_file_id IS NULL AND EXISTS (SELECT FROM public.ministry_profile_fields
      WHERE tenant_id=b.tenant_id AND field='cover' AND visibility='public');
    IF p_image IS NULL THEN
      result := public.ministry_public_profile(b.tenant_id,NULL);
      IF result IS NOT NULL THEN
        result := jsonb_build_object('fields',(result->'fields') - ARRAY['logo','cover']::text[],
          'locations',result->'locations','logo',logo,'cover',cover);
      END IF;
    ELSIF (p_image='logo' AND logo) OR (p_image='cover' AND cover) THEN
      result := public.ministry_public_profile(b.tenant_id,p_image);
    END IF;
  END IF;
  PERFORM public.bio_scope_restore(prior);
  RETURN result;
END $$;
--> statement-breakpoint
-- A page with no name of its own publishes: the server checks the name it will show (its own or the Settings one) before calling this.
DO $$
DECLARE definition text := pg_get_functiondef('public.bio_transition_scoped(uuid,text,integer)'::regprocedure);
  condition constant text := $c$btrim(coalesce(page.draft->>'name', '')) = '' OR $c$;
BEGIN
  IF length(definition) - length(replace(definition, condition, '')) <> length(condition) THEN
    RAISE EXCEPTION 'expected one name condition in bio_transition_scoped';
  END IF;
  EXECUTE replace(definition, condition, '');
END $$;--> statement-breakpoint
-- Whether Settings holds a public logo and cover, for whoever may edit the page. A Website collaborator may not read those rows (0256), yet publishes
-- a page that follows them; this answers yes or no and never a file.
CREATE FUNCTION public.bio_settings_pictures(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  actor text := nullif(current_setting('app.user_id', true), '');
  scope uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
  prior jsonb := public.bio_scope_clear(true);
  result jsonb;
BEGIN
  IF actor IS NULL OR p_tenant IS DISTINCT FROM scope THEN RAISE insufficient_privilege; END IF;
  PERFORM set_config('app.bio_tenant', p_tenant::text, true);
  -- access_role reads a collaborator's grant only for the current ministry.
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  PERFORM 1 FROM public.workspace_members WHERE tenant_id = p_tenant AND user_id = actor
    AND public.bio_role_can(public.access_role(tenant_id, user_id, 'website', role_id));
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  SELECT jsonb_build_object(
    'logo', coalesce(bool_or(field = 'logo'), false),
    'cover', coalesce(bool_or(field = 'cover'), false)) INTO result
  FROM public.ministry_profile_fields
  WHERE tenant_id = p_tenant AND visibility = 'public' AND field IN ('logo','cover') AND btrim(coalesce(value #>> '{}', '')) <> '';
  PERFORM public.bio_scope_restore(prior);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.bio_settings_pictures(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bio_settings_pictures(uuid) TO harvest_app;
--> statement-breakpoint
-- The Locations and Contact blocks lead somewhere too, so their clicks are counted like the other blocks' (U05).
DO $$
DECLARE definition text := pg_get_functiondef('public.bio_record_click_scoped(text,text,text)'::regprocedure);
  listed constant text := $c$'contact','location','live')$c$;
BEGIN
  IF length(definition) - length(replace(definition, listed, '')) <> length(listed) THEN
    RAISE EXCEPTION 'expected one clickable list in bio_record_click_scoped';
  END IF;
  EXECUTE replace(definition, listed, $c$'contact','location','live','locations','contacts')$c$);
END $$;
