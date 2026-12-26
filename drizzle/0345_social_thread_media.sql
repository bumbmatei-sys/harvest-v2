-- Pictures per post of a thread: the publisher also gets the files that later posts name. Same checks as before; grants are kept by CREATE OR REPLACE.
CREATE OR REPLACE FUNCTION public.social_publish_media(p_tenant uuid, p_post uuid, p_lock uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE payload jsonb; result jsonb;
BEGIN
  PERFORM set_config('app.social_definer', 'on', true);
  SELECT p.delivery INTO payload FROM public.social_posts p
    JOIN public.social_connections c ON c.tenant_id = p.tenant_id AND c.id = p.connection_id
    WHERE p.tenant_id = p_tenant AND p.id = p_post AND p.lock_token = p_lock AND p.status = 'publishing'
      AND p.locked_at > now() - interval '1 hour' AND c.status = 'active' AND c.health <> 'failing';
  PERFORM set_config('app.social_definer', '', true);
  IF payload IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.social_media_tenant', p_tenant::text, true);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'key', f.key, 'name', f.name, 'mime', f.mime,
    'size', f.size, 'metadata', f.media_metadata)), '[]'::jsonb) INTO result
    FROM public.files f WHERE f.tenant_id = p_tenant AND f.status = 'ready' AND (
      EXISTS (SELECT 1 FROM jsonb_array_elements(payload->'media') item WHERE item->>'fileId' = f.id::text)
      OR payload->'options'->>'coverFileId' = f.id::text
      -- A later post of a thread carries its own pictures: {text, media: [{fileId}]}; a post without any is a plain string.
      OR jsonb_path_exists(payload, '$.thread[*].media[*].fileId ? (@ == $id)', jsonb_build_object('id', f.id::text))
      OR EXISTS (SELECT 1 FROM jsonb_array_elements(payload->'options'->'subtitles') track WHERE track->>'fileId' = f.id::text)
    );
  PERFORM set_config('app.social_media_tenant', '', true);
  RETURN result;
END $$;
