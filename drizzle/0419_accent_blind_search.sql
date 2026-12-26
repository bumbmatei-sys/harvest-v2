-- Searching for a person, member or organisation ignores accents as well as case. Built from core functions only (lower, normalize, regexp_replace,
-- translate; PostgreSQL 13 and later), so no extension is needed. The browser does the same in src/lib/search-fold.ts. Number provisional.
CREATE FUNCTION public.search_fold(p_text text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT pg_catalog.translate(pg_catalog.regexp_replace(pg_catalog."normalize"(pg_catalog.lower(p_text), 'NFD'),
    E'[\u0300-\u036f\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u064b-\u065f\u0670\u1ab0-\u1aff\u20d0-\u20ff]', '', 'g'), 'đłøħŧı', 'dlohti')
$$;
--> statement-breakpoint
-- "Is this person already here?" compares folded names.
CREATE INDEX contacts_tenant_folded_name_idx ON public.contacts (tenant_id, public.search_fold(normalized_name));
--> statement-breakpoint
-- The database's own searches for people and ministries, patched from their live bodies.
DO $$
DECLARE definition text; step record;
BEGIN
  FOR step IN SELECT * FROM (VALUES
    ('public.community_dm_people(text,text)', $a$strpos(lower(u.name), lower(coalesce(p_query, '')))$a$,
      $b$strpos(public.search_fold(u.name), public.search_fold(coalesce(p_query, '')))$b$, 1),
    ('public.community_member_roster_page(text,boolean,text,integer)', $a$strpos(lower(CASE WHEN p_chat THEN u.name ELSE coalesce(p.display_name, u.name) END), wanted)$a$,
      $b$strpos(public.search_fold(CASE WHEN p_chat THEN u.name ELSE coalesce(p.display_name, u.name) END), public.search_fold(wanted))$b$, 1),
    ('public.community_moderation_members_page(text,text,integer)', $a$strpos(lower(u.name), wanted)$a$, $b$strpos(public.search_fold(u.name), public.search_fold(wanted))$b$, 1),
    ('public.event_checkin_perform(uuid,uuid,text,text,jsonb)', $a$strpos(lower(u.name), lower(p_input->>'q'))$a$, $b$strpos(public.search_fold(u.name), public.search_fold(p_input->>'q'))$b$, 1),
    ('public.minister_search(uuid,jsonb,text,uuid)', $a$strpos(lower(m.display_name), lower(p_filters->>'name'))$a$,
      $b$strpos(public.search_fold(m.display_name), public.search_fold(p_filters->>'name'))$b$, 1),
    ('public.church_directory_search(text,text,uuid)', $a$strpos(lower(n.value #>> '{}'), lower(p_name))$a$, $b$strpos(public.search_fold(n.value #>> '{}'), public.search_fold(p_name))$b$, 0),
    ('public.church_directory_nearby(double precision,double precision,double precision,double precision,double precision,double precision,double precision,text,double precision,uuid,text,integer,text,jsonb)',
      $a$strpos(lower(n.value #>> '{}'), lower(p_name))$a$, $b$strpos(public.search_fold(n.value #>> '{}'), public.search_fold(p_name))$b$, 0),
    ('public.church_directory_map(double precision,double precision,double precision,double precision,text,text,integer,text,jsonb)',
      $a$strpos(lower(n.value #>> '{}'), lower(p_name))$a$, $b$strpos(public.search_fold(n.value #>> '{}'), public.search_fold(p_name))$b$, 0)
  ) AS s(fn, anchor, wanted, times) LOOP
    definition := pg_catalog.pg_get_functiondef(step.fn::regprocedure);
    -- times 0: every occurrence (at least one).
    IF pg_catalog.strpos(definition, step.anchor) = 0 OR (step.times > 0 AND pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, step.anchor, '')) <> step.times * pg_catalog.length(step.anchor)) THEN
      RAISE EXCEPTION 'accent-blind search: unexpected body of %', step.fn; END IF;
    EXECUTE pg_catalog.replace(definition, step.anchor, step.wanted);
  END LOOP;
END $$;
