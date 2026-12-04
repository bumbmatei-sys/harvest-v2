-- Keep the verifier aligned with the two reserved domains already accepted by synthetic intake.
-- Patch only the address guard. Preserve the function's ownership, grants, search path, proof,
-- locks, expiry and consent/association transaction.
DO $$
DECLARE
  target regprocedure := 'public.connect_associate_verified(uuid,uuid,text,text,text)'::regprocedure;
  definition text := pg_catalog.pg_get_functiondef(target);
  needle text := $find$u.email !~* '^[^@[:space:]]+@example[.]test$'$find$;
  replacement text := $patch$u.email !~* '^[^@[:space:]]+@example[.](test|invalid)$'$patch$;
BEGIN
  IF (length(definition) - length(replace(definition, needle, ''))) <> length(needle) THEN
    RAISE EXCEPTION 'Expected exactly one synthetic address check in %', target;
  END IF;
  EXECUTE replace(definition, needle, replacement);
END $$;
