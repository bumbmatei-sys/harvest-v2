-- The answer to your own request to join a community is always told, like a warning or an appeal answer: no switch for the kind or the whole
-- communities area silences it. Only the one list of locked kinds (0335, 0375) changes.
DO $$ DECLARE definition text; patched text;
BEGIN
  definition := pg_catalog.pg_get_functiondef('public.notification_kind_locked(text)'::regprocedure);
  patched := pg_catalog.replace(definition, $a$'community_warning',$a$, $b$'community_warning','community_application',$b$);
  IF definition = patched THEN RAISE EXCEPTION 'application always told: unexpected list of locked kinds'; END IF;
  EXECUTE patched;
END $$;
