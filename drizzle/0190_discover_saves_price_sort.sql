CREATE TABLE "discover_saves" (
	"user_id" text NOT NULL,
	"resource_type" text NOT NULL,
	"resource_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discover_saves_user_id_resource_type_resource_id_pk" PRIMARY KEY("user_id","resource_type","resource_id"),
	CONSTRAINT "discover_saves_type" CHECK ("discover_saves"."resource_type" in ('community','course','product'))
);
--> statement-breakpoint
ALTER TABLE "discover_listings" ADD COLUMN "price_cents" integer;--> statement-breakpoint
ALTER TABLE "discover_listings" ADD COLUMN "price_currency" text;--> statement-breakpoint
ALTER TABLE "discover_saves" ADD CONSTRAINT "discover_saves_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discover_saves_user_idx" ON "discover_saves" USING btree ("user_id","created_at");--> statement-breakpoint
ALTER TABLE "discover_listings" ADD CONSTRAINT "discover_listing_price" CHECK (("discover_listings"."price_cents" is null or "discover_listings"."price_cents" >= 0) and ("discover_listings"."price_currency" is null or "discover_listings"."price_currency" in ('USD','EUR','GBP')));-- Discover price sorts and prices (founder, 4 Dec 2026). Backfill existing rows: 0 for a free listing, the landing page's list price and currency
-- for a paid course or product, and null (unknown, sorted last) for a paid community, which has no amount. The migration role obeys FORCE RLS
-- without BYPASSRLS, so it reads and writes through two policies that exist only for the length of this statement.
DO $$ BEGIN
  EXECUTE format('CREATE POLICY discover_price_backfill ON public.discover_listings TO %I USING (true) WITH CHECK (true)', current_user);
  EXECUTE format('CREATE POLICY discover_price_backfill ON public.catalog_landings FOR SELECT TO %I USING (true)', current_user);
  UPDATE public.discover_listings d SET (price_cents, price_currency) = (
    SELECT CASE WHEN d.is_free THEN 0 ELSE l.price_cents END, CASE WHEN d.is_free THEN NULL ELSE l.currency END
    FROM (SELECT NULL::integer AS price_cents, NULL::text AS currency) empty
    LEFT JOIN public.catalog_landings l ON d.resource_type IN ('course', 'product') AND l.tenant_id = d.tenant_id AND l.item_id = d.resource_id);
  DROP POLICY discover_price_backfill ON public.discover_listings;
  DROP POLICY discover_price_backfill ON public.catalog_landings;
END $$;--> statement-breakpoint
-- Member count on public Discover (founder, 4 Dec 2026): a community shows "N members" once it has 5 or more active members (the small-group rule of
-- the fundraising page); below 5 nothing is returned. A count only: the helper reads active rows of the one community it is given under its own flag,
-- restores the flag before it returns (so it is safe inside discover_search), and is not callable by the application role.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY discover_member_count ON public.community_memberships FOR SELECT TO %I
    USING (status = 'active' AND community_id::text = nullif(current_setting('app.discover_member_count', true), ''))$p$, current_user);
END $$;--> statement-breakpoint
CREATE FUNCTION public.discover_member_count(p_community uuid) RETURNS integer
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result integer; previous text := current_setting('app.discover_member_count', true);
BEGIN
  IF p_community IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.discover_member_count', p_community::text, true);
  SELECT count(*)::integer INTO result FROM public.community_memberships m WHERE m.community_id = p_community AND m.status = 'active';
  PERFORM set_config('app.discover_member_count', coalesce(previous, ''), true);
  RETURN CASE WHEN result >= 5 THEN result END;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.discover_member_count(uuid) FROM PUBLIC, harvest_app;--> statement-breakpoint
-- The definer entry resets blank the new flag too (0188 pattern; each must apply exactly once).
DO $$
DECLARE item record; original text; patched text; anchor text := '''app.recent_items_erase''';
  replacement text := anchor || ',''app.discover_member_count''';
BEGIN
  FOR item IN SELECT unnest(ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()']) AS signature LOOP
    original := pg_catalog.pg_get_functiondef(item.signature::regprocedure);
    patched := pg_catalog.replace(original, anchor, replacement);
    IF pg_catalog.length(patched) - pg_catalog.length(original) <> pg_catalog.length(replacement) - pg_catalog.length(anchor) THEN
      RAISE EXCEPTION '0190: expected one reset insertion point in %', item.signature;
    END IF;
    EXECUTE patched;
  END LOOP;
END $$;--> statement-breakpoint
-- discover_search takes two more sorts and returns the price and the member count. Price low to high and high to low order by the listing's list price (a free listing counts
-- as 0 even before a refresh); an unknown price sorts last in both directions. Ties keep the existing stable order (most recent change, then the id).
-- The retired 'name' sort stays accepted here for any caller still sending it; the application maps it to relevance. Anchored exact-once patches.
DO $$ DECLARE patch record; def text; updated text; BEGIN
  FOR patch IN SELECT * FROM (VALUES
    (1, $a$IF p_sort IS NULL OR p_sort NOT IN ('relevance','newest','name') THEN$a$,
      $a$IF p_sort IS NULL OR p_sort NOT IN ('relevance','newest','name','price_asc','price_desc') THEN$a$),
    (2, $a$CASE WHEN p_sort = 'name' THEN lower(v.name) END ASC NULLS LAST, v.updated_at DESC, v.resource_id DESC$a$,
      $a$CASE WHEN p_sort = 'name' THEN lower(v.name) END ASC NULLS LAST,
      CASE WHEN p_sort = 'price_asc' THEN CASE WHEN v.is_free THEN 0 ELSE v.price_cents END END ASC NULLS LAST,
      CASE WHEN p_sort = 'price_desc' THEN CASE WHEN v.is_free THEN 0 ELSE v.price_cents END END DESC NULLS LAST, v.updated_at DESC, v.resource_id DESC$a$),
    (3, $a$'free', x.is_free, 'pricing', x.pricing,$a$,
      $a$'free', x.is_free, 'pricing', x.pricing, 'priceCents', CASE WHEN x.is_free THEN 0 ELSE x.price_cents END,
      'currency', CASE WHEN x.is_free THEN NULL ELSE x.price_currency END,
      'memberCount', CASE WHEN x.resource_type = 'community' THEN public.discover_member_count(x.resource_id) END,$a$)
  ) AS p(n, anchor, replacement) ORDER BY n
  LOOP
    def := pg_catalog.pg_get_functiondef('public.discover_search(text,text,text,text,text,boolean,text,integer,integer)'::regprocedure);
    updated := pg_catalog.replace(def, patch.anchor, patch.replacement);
    IF pg_catalog.length(updated) - pg_catalog.length(def) <> pg_catalog.length(patch.replacement) - pg_catalog.length(patch.anchor) THEN
      RAISE EXCEPTION '0190: expected one discover_search anchor (patch %)', patch.n;
    END IF;
    EXECUTE updated;
  END LOOP;
END $$;
--> statement-breakpoint
-- Saved listings (founder, 4 Dec 2026). The person reads, adds and removes only their own rows; nobody else (staff, ministries, the worker) reads
-- them. discover_search reads them, as its owner, only for the caller named by app.user_id and only while app.discover_read is on.
ALTER TABLE public.discover_saves ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.discover_saves FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.discover_saves FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.discover_saves TO harvest_app;--> statement-breakpoint
CREATE POLICY discover_saves_own ON public.discover_saves TO harvest_app
  USING (user_id = nullif(current_setting('app.user_id', true), ''))
  WITH CHECK (user_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
DO $$ DECLARE live text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$; BEGIN
  EXECUTE format($p$CREATE POLICY discover_saves_search ON public.discover_saves FOR SELECT TO %I
    USING (current_setting('app.discover_read', true) = 'on' AND user_id = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
  -- Download my data (0134 pattern) and account deletion (0136 pattern), each for the caller's own rows only.
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.discover_saves FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND user_id = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
  EXECUTE format($p$CREATE POLICY account_erase_user_id ON public.discover_saves TO %I
      USING ((user_id IS NULL OR user_id = nullif(current_setting('app.user_id', true), '')) AND %s)
      WITH CHECK ((user_id IS NULL OR user_id = nullif(current_setting('app.user_id', true), '')) AND %s)$p$, current_user, live, live);
END $$;--> statement-breakpoint
-- discover_search takes a tenth argument, p_saved (default false): only the caller's saved listings, still under every visibility rule, so a save of
-- a listing that is no longer public never shows. The caller's saves are read once, before the entry resets (blog_scope_clear blanks app.user_id
-- and every definer flag), and only the caller's own rows. Recreated from the live definition (keeping every earlier patch), then the nine-argument
-- one goes.
DO $$ DECLARE def text; updated text;
  head_anchor constant text := $a$p_offset integer, p_limit integer)$a$;
  head_new constant text := $a$p_offset integer, p_limit integer, p_saved boolean DEFAULT false)$a$;
  declare_anchor constant text := $a$DECLARE q text :=$a$;
  declare_new constant text := $a$DECLARE saved_keys text[] := '{}'; q text :=$a$;
  read_anchor constant text := $a$  PERFORM public.blog_scope_clear();$a$;
  read_new constant text := $a$  IF coalesce(p_saved, false) THEN
    PERFORM set_config('app.discover_read', 'on', true);
    SELECT coalesce(array_agg(sv.resource_type || ':' || sv.resource_id::text), '{}') INTO saved_keys FROM public.discover_saves sv
      WHERE sv.user_id = nullif(current_setting('app.user_id', true), '');
  END IF;
  PERFORM public.blog_scope_clear();$a$;
  filter_anchor constant text := $a$AND (p_free IS NULL OR d.is_free = p_free)$a$;
  filter_new constant text := $a$AND (p_free IS NULL OR d.is_free = p_free)
      AND (NOT coalesce(p_saved, false) OR (d.resource_type || ':' || d.resource_id::text) = ANY (saved_keys))$a$;
BEGIN
  def := pg_catalog.pg_get_functiondef('public.discover_search(text,text,text,text,text,boolean,text,integer,integer)'::regprocedure);
  updated := pg_catalog.replace(def, head_anchor, head_new);
  IF pg_catalog.length(updated) - pg_catalog.length(def) <> pg_catalog.length(head_new) - pg_catalog.length(head_anchor) THEN
    RAISE EXCEPTION '0190: expected one discover_search signature';
  END IF;
  def := updated;
  updated := pg_catalog.replace(def, declare_anchor, declare_new);
  IF pg_catalog.length(updated) - pg_catalog.length(def) <> pg_catalog.length(declare_new) - pg_catalog.length(declare_anchor) THEN
    RAISE EXCEPTION '0190: expected one discover_search declaration';
  END IF;
  def := updated;
  updated := pg_catalog.replace(def, read_anchor, read_new);
  IF pg_catalog.length(updated) - pg_catalog.length(def) <> pg_catalog.length(read_new) - pg_catalog.length(read_anchor) THEN
    RAISE EXCEPTION '0190: expected one discover_search entry reset';
  END IF;
  def := updated;
  updated := pg_catalog.replace(def, filter_anchor, filter_new);
  IF pg_catalog.length(updated) - pg_catalog.length(def) <> pg_catalog.length(filter_new) - pg_catalog.length(filter_anchor) THEN
    RAISE EXCEPTION '0190: expected one discover_search free filter';
  END IF;
  EXECUTE updated;
  DROP FUNCTION public.discover_search(text,text,text,text,text,boolean,text,integer,integer);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.discover_search(text,text,text,text,text,boolean,text,integer,integer,boolean) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.discover_search(text,text,text,text,text,boolean,text,integer,integer,boolean) TO harvest_app;--> statement-breakpoint
-- Download my data lists the saves; account deletion removes them. Anchored exact-once patches (0154 and 0164 patterns), so entries other
-- migrations added are kept.
DO $$ DECLARE def text; patched text;
  erase_anchor constant text := E'  DELETE FROM public.discover_reports WHERE reporter_id = actor;\n';
  erase_new constant text := E'  DELETE FROM public.discover_reports WHERE reporter_id = actor;\n  DELETE FROM public.discover_saves WHERE user_id = actor;\n';
  export_anchor constant text := $a$  LOOP
    IF pg_catalog.jsonb_array_length(section) > cap$a$;
  export_new constant text := $s$    UNION ALL
    SELECT 'discoverSaves', coalesce(jsonb_agg(x ORDER BY created_at, resource_type, resource_id), '[]') FROM (
      SELECT s.created_at, s.resource_type, s.resource_id, jsonb_build_object('type', s.resource_type, 'id', s.resource_id, 'savedAt', s.created_at) x
      FROM public.discover_saves s WHERE s.user_id = actor ORDER BY s.created_at, s.resource_type, s.resource_id LIMIT cap + 1) q
$s$;
BEGIN
  def := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(def, erase_anchor, erase_new);
  IF pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(erase_new) - pg_catalog.length(erase_anchor) THEN
    RAISE EXCEPTION 'account_delete: expected exactly one discover_reports delete to extend';
  END IF;
  EXECUTE patched;
  def := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(def, export_anchor, export_new || export_anchor);
  IF pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(export_new) THEN
    RAISE EXCEPTION 'account_export: expected one section insertion point';
  END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.account_delete(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.account_delete(text) TO harvest_app;
