-- Placeholder number 0900: the orchestrator gives the final one. The import's "Kind of person" words come back in the list's own order:
-- 0315 read them from a subquery with no ORDER BY, so the order followed whichever plan the database picked.
CREATE OR REPLACE FUNCTION public.crm_import_kinds(p_cell text) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH words AS (SELECT pg_catalog.lower(pg_catalog.btrim(word, U&'\0009\000a\000b\000c\000d\0020\00a0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200a\2028\2029\202f\205f\3000\feff')) AS word FROM pg_catalog.unnest(pg_catalog.regexp_split_to_array(coalesce(p_cell, ''), '[,;|]')) AS word)
  SELECT CASE WHEN EXISTS (SELECT 1 FROM words WHERE word <> '' AND word <> ALL (ARRAY['member', 'visitor', 'donor'])) THEN NULL
    ELSE ARRAY(SELECT listed.kind FROM pg_catalog.unnest(ARRAY['member', 'visitor', 'donor']) WITH ORDINALITY AS listed(kind, position) WHERE listed.kind IN (SELECT word FROM words) ORDER BY listed.position) END
$$;
