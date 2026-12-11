-- Prayer review names the sender. The staff read of public.community_live_prayer_read (owners, admins and moderators: chat:moderate) now
-- also returns the sender's account name ('authorName'), for named and anonymous-to-the-wall requests alike, under the same rules as before:
-- the same role check, the same community and tenant scope, and the same audit row per request returned, which now records that the
-- sender's name was disclosed. The member wall read is unchanged and never carries an author id or, for anonymous requests, a name.
-- The function keeps its context/done pair, so app.* settings are reset on every return path as before.
DO $$
DECLARE patch record; definition text := pg_get_functiondef('public.community_live_prayer_read(text,uuid,uuid,boolean)'::regprocedure);
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ($old$    CASE WHEN p_staff THEN jsonb_build_object('authorId',p.author_id,'identity',p.identity,$old$,
     $new$    CASE WHEN p_staff THEN jsonb_build_object('authorId',p.author_id,
      'authorName',(SELECT nullif(u.name,'') FROM public.users u WHERE u.id=p.author_id),'identity',p.identity,$new$),
    ($old$    INSERT INTO public.audit_logs(tenant_id,actor_id,action,target_id)
      SELECT ctx.tenant,actor,'community.live.prayer.review_read',entry->>'id'$old$,
     $new$    INSERT INTO public.audit_logs(tenant_id,actor_id,action,target_id,metadata)
      SELECT ctx.tenant,actor,'community.live.prayer.review_read',entry->>'id',jsonb_build_object('sender',true)$new$)
  ) AS p(anchor, replacement) LOOP
    IF length(definition) - length(replace(definition, patch.anchor, '')) <> length(patch.anchor) THEN
      RAISE EXCEPTION 'community_live_prayer_read: expected one occurrence of %', patch.anchor;
    END IF;
    definition := replace(definition, patch.anchor, patch.replacement);
  END LOOP;
  EXECUTE definition;
END $$;
