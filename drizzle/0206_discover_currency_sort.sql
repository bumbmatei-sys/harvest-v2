-- Derive a price key from the original approved listing projection. Free is zero in the
-- viewer's currency group; price-less or currency-less paid listings come last.
DO $$
DECLARE patch record; definition text := pg_get_functiondef(
  'public.discover_search(text,text,text,text,text,boolean,text,integer,integer,boolean)'::regprocedure);
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ($a$p_saved boolean DEFAULT false)$a$,
     $a$p_saved boolean DEFAULT false,p_currency text DEFAULT 'USD',p_after jsonb DEFAULT NULL)$a$),
    ($a$  ranked AS ($a$,
     $a$  keyed AS (
    SELECT v.*,
      CASE WHEN v.is_free OR (v.price_cents IS NOT NULL AND v.price_currency=p_currency) THEN 0
        WHEN v.price_cents IS NOT NULL AND v.price_currency IS NOT NULL THEN 1 ELSE 2 END AS price_group,
      CASE WHEN v.is_free OR v.price_cents IS NULL THEN '' ELSE coalesce(v.price_currency,'') END AS own_currency,
      CASE WHEN v.is_free OR v.price_currency IS NULL THEN 0
        WHEN p_sort='price_desc' THEN -coalesce(v.price_cents,0) ELSE coalesce(v.price_cents,0) END AS sort_amount
    FROM visible v WHERE p_type IS NULL OR v.resource_type=p_type
  ), price_keys AS (
    SELECT k.*, CASE WHEN k.price_group=1 THEN k.own_currency ELSE '' END COLLATE "C" AS sort_currency
    FROM keyed k
  ), ranked AS ($a$),
    ($a$      CASE WHEN p_sort = 'price_asc' THEN CASE WHEN v.is_free THEN 0 ELSE v.price_cents END END ASC NULLS LAST,
      CASE WHEN p_sort = 'price_desc' THEN CASE WHEN v.is_free THEN 0 ELSE v.price_cents END END DESC NULLS LAST, v.updated_at DESC, v.resource_id DESC) AS rn
    FROM visible v WHERE p_type IS NULL OR v.resource_type = p_type$a$,
     $a$      CASE WHEN p_sort IN ('price_asc','price_desc') THEN v.price_group END,
      CASE WHEN p_sort IN ('price_asc','price_desc') THEN v.sort_currency END,
      CASE WHEN p_sort IN ('price_asc','price_desc') THEN v.sort_amount END,
      v.updated_at DESC, v.resource_id DESC, v.resource_type) AS rn
    FROM price_keys v
    WHERE p_after IS NULL OR p_sort NOT IN ('price_asc','price_desc')
      OR (v.price_group,v.sort_currency,v.sort_amount) >
         ((p_after->>'group')::int,(p_after->>'currency') COLLATE "C",(p_after->>'amount')::int)
      OR ((v.price_group,v.sort_currency,v.sort_amount) =
         ((p_after->>'group')::int,(p_after->>'currency') COLLATE "C",(p_after->>'amount')::int)
        AND ((v.updated_at,v.resource_id) < ((p_after->>'at')::timestamptz,(p_after->>'id')::uuid)
          OR ((v.updated_at,v.resource_id) = ((p_after->>'at')::timestamptz,(p_after->>'id')::uuid)
            AND v.resource_type > p_after->>'type')))$a$),
    ($a$'hasMore', (SELECT count(*) FROM page) > lim,$a$,
     $a$'hasMore', (SELECT count(*) FROM page) > lim,
    'priceCursor', CASE WHEN p_sort IN ('price_asc','price_desc') AND (SELECT count(*) FROM page)>lim THEN
      (SELECT jsonb_build_object('group',price_group,'currency',sort_currency,'amount',sort_amount,
        'at',updated_at,'id',resource_id,'type',resource_type) FROM page WHERE rn=off+lim) END,$a$),
    ($a$  IF p_sort IS NULL$a$,
     $a$  IF p_currency IS NULL OR p_currency NOT IN ('USD','EUR','GBP','RON') THEN
    RAISE invalid_parameter_value;
  END IF;
  IF p_sort IS NULL$a$)
  ) AS p(anchor,replacement)
  LOOP
    IF length(definition) - length(replace(definition,patch.anchor,'')) <> length(patch.anchor) THEN
      RAISE EXCEPTION 'discover_search: expected one anchor (%)',left(patch.anchor,60);
    END IF;
    definition := replace(definition,patch.anchor,patch.replacement);
  END LOOP;
  EXECUTE definition;
  DROP FUNCTION public.discover_search(text,text,text,text,text,boolean,text,integer,integer,boolean);
END $$;
REVOKE ALL ON FUNCTION public.discover_search(text,text,text,text,text,boolean,text,integer,integer,boolean,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.discover_search(text,text,text,text,text,boolean,text,integer,integer,boolean,text,jsonb) TO harvest_app;
