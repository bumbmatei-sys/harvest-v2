// A stand-in for `public.public_event_search` (Builder 9's migration 0314): the agreed signature over a test table of made-up events. Remove with the
// fake's callers once the real function is in.
export const fakeSearchSql = `
  CREATE TABLE public.fake_public_events (id uuid PRIMARY KEY, title text NOT NULL, starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, time_zone text NOT NULL,
    online boolean NOT NULL, place text, host text NOT NULL, handle text NOT NULL, slug text NOT NULL);
  CREATE FUNCTION public.public_event_search(p_q text, p_from timestamptz, p_to timestamptz, p_after_start timestamptz, p_after_id uuid, p_limit int DEFAULT 24)
  RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q."startsAt", q.id), '[]'::jsonb) FROM (
      SELECT e.id, e.title, e.starts_at AS "startsAt", e.ends_at AS "endsAt", e.time_zone AS "timeZone", e.online, e.place, e.host, e.handle, e.slug
      FROM public.fake_public_events e
      WHERE (p_q IS NULL OR position(lower(p_q) in lower(e.title || ' ' || e.host)) > 0)
        AND e.ends_at > coalesce(p_from, now()) AND (p_to IS NULL OR e.starts_at < p_to)
        AND (p_after_start IS NULL OR (e.starts_at, e.id) > (p_after_start, p_after_id))
      ORDER BY e.starts_at, e.id LIMIT least(greatest(coalesce(p_limit, 24), 1), 50)) q
  $$;
  GRANT EXECUTE ON FUNCTION public.public_event_search(text, timestamptz, timestamptz, timestamptz, uuid, int) TO harvest_app;`;
export const fakeSearchDrop = "DROP FUNCTION public.public_event_search(text, timestamptz, timestamptz, timestamptz, uuid, int); DROP TABLE public.fake_public_events;";
export const fakeEventInsert = "insert into public.fake_public_events (id,title,starts_at,ends_at,time_zone,online,place,host,handle,slug) values ($1,$2,$3,$4,'UTC',$5,$6,$7,$8,$9)";
