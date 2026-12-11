-- Keep the full rating aggregate on the same visible review set.
DO $$
DECLARE patch record; definition text := pg_get_functiondef('public.catalog_landing(text)'::regprocedure);
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ($old$photo boolean := false; result jsonb;$old$,
     $new$photo boolean := false; result jsonb; prior jsonb;$new$),
    ($old$  IF public.catalog_access(p_slug, 'metadata') IS NULL THEN RETURN NULL; END IF;$old$,
     $new$  prior := public.blog_scope_clear();
  PERFORM set_config('app.user_id', coalesce(actor, ''), true);
  IF public.catalog_access(p_slug, 'metadata') IS NULL THEN
    PERFORM public.blog_scope_restore(prior);
    RETURN NULL;
  END IF;$new$),
    ($old$  IF item.id IS NULL THEN RETURN NULL; END IF;$old$,
     $new$  IF item.id IS NULL THEN
    PERFORM public.blog_scope_restore(prior);
    RETURN NULL;
  END IF;$new$),
    ($old$jsonb_build_object('average', round(avg(r.rating)::numeric, 1), 'count', count(*))$old$,
     $new$jsonb_build_object('average', round(avg(r.rating)::numeric, 1), 'count', count(*),
      'breakdown', jsonb_build_object(
        '1', count(*) FILTER (WHERE r.rating = 1),
        '2', count(*) FILTER (WHERE r.rating = 2),
        '3', count(*) FILTER (WHERE r.rating = 3),
        '4', count(*) FILTER (WHERE r.rating = 4),
        '5', count(*) FILTER (WHERE r.rating = 5)))$new$),
    ($old$  PERFORM set_config('app.catalog_tenant', '', true);
  RETURN result$old$,
     $new$  PERFORM public.blog_scope_restore(prior);
  RETURN result$new$)
  ) AS p(anchor, replacement) LOOP
    IF length(definition) - length(replace(definition, patch.anchor, '')) <> length(patch.anchor) THEN
      RAISE EXCEPTION 'catalog_landing: expected one occurrence of %', patch.anchor;
    END IF;
    definition := replace(definition, patch.anchor, patch.replacement);
  END LOOP;
  EXECUTE definition;
END $$;
