-- All area-gated producers skip inserts when a recipient has switched off the area.
CREATE OR REPLACE FUNCTION public.notification_area_gate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE category text := TG_ARGV[1];
BEGIN
  IF category = 'crm' THEN
    category := CASE
      WHEN NEW.kind = 'task_assigned' THEN 'taskAssignments'
      WHEN NEW.kind = 'ownership_transfer' THEN 'ministryAdministration'
      WHEN NEW.kind IN ('volunteer_assigned','volunteer_changed','volunteer_reminder','volunteer_swap_requested') THEN 'volunteers'
    END;
  END IF;
  IF category IS NOT NULL AND
    (public.notification_area_lookup(NEW.tenant_id, to_jsonb(NEW)->>TG_ARGV[0], category)).enabled IS FALSE THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
-- A fresh opt-in starts a new email window. This owner-only invoker helper
-- uses the existing transaction-local recipient lookup and restores its scope.
CREATE FUNCTION public.notification_community_email_since(p_tenant uuid, p_user text) RETURNS timestamptz
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN p.enabled IS FALSE THEN 'infinity'::timestamptz
              ELSE coalesce(p.updated_at, '-infinity'::timestamptz) END
  FROM public.notification_area_lookup(p_tenant, p_user, 'communities') p
$$;
REVOKE ALL ON FUNCTION public.notification_community_email_since(uuid, text) FROM PUBLIC, harvest_app;
--> statement-breakpoint
-- Check the area at enqueue, claim and again at the existing pre-send check.
-- Ignore historical email-only source rows even after the area is switched back on.
DO $$
DECLARE patch record; definition text;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ('public.community_email_enqueue(integer)', 'DECLARE t uuid;',
      'DECLARE prior jsonb; t uuid;'),
    ('public.community_email_enqueue(integer)', $old$  PERFORM set_config('app.community_email_worker', 'on', true);$old$,
      $new$  prior := public.blog_scope_clear();
  PERFORM set_config('app.community_email_worker', 'on', true);$new$),
    ('public.community_email_enqueue(integer)', $old$         AND coalesce(m.email_frequency, 'important') <> 'off'$old$,
      $new$         AND n.in_app AND n.updated_at >= public.notification_community_email_since(n.tenant_id, n.recipient_id)
         AND coalesce(m.email_frequency, 'important') <> 'off'$new$),
    ('public.community_email_enqueue(integer)', 'AND n.updated_at >= mv.since AND n.updated_at < v_end)',
      'AND n.in_app AND n.updated_at >= greatest(mv.since, public.notification_community_email_since(mv.tenant_id, mv.user_id))
             AND n.updated_at < v_end)'),
    ('public.community_email_enqueue(integer)', 'PERFORM public.community_definer_reset();',
      'PERFORM public.blog_scope_restore(prior);'),
    ('public.community_email_claim(integer)', 'DECLARE r record;',
      'DECLARE prior jsonb; email_since timestamptz; r record;'),
    ('public.community_email_claim(integer)', $old$  PERFORM set_config('app.community_email_worker', 'on', true);$old$,
      $new$  prior := public.blog_scope_clear();
  PERFORM set_config('app.community_email_worker', 'on', true);$new$),
    ('public.community_email_claim(integer)', '    SELECT u.email, u.name INTO v_user',
      $new$    email_since := public.notification_community_email_since(r.tenant_id, r.recipient_id);
    IF email_since = 'infinity'::timestamptz THEN
      UPDATE public.community_email_deliveries SET status = 'skipped', last_error = 'area_disabled', locked_until = NULL WHERE id = r.id;
      CONTINUE;
    END IF;
    SELECT u.email, u.name INTO v_user$new$),
    ('public.community_email_claim(integer)', 'WHERE n.id = r.notification_id AND n.read_at IS NULL;',
      'WHERE n.id = r.notification_id AND n.read_at IS NULL AND n.in_app AND n.updated_at >= email_since;'),
    ('public.community_email_claim(integer)', 'AND n.updated_at >= r.window_start AND n.updated_at < r.window_end',
      'AND n.in_app AND n.updated_at >= greatest(r.window_start, email_since) AND n.updated_at < r.window_end'),
    ('public.community_email_claim(integer)', 'PERFORM public.community_definer_reset();',
      'PERFORM public.blog_scope_restore(prior);'),
    ('public.community_email_check_suppression(uuid,text,text)', 'DECLARE delivery public.community_email_deliveries%ROWTYPE;',
      'DECLARE prior jsonb; delivery public.community_email_deliveries%ROWTYPE;'),
    ('public.community_email_check_suppression(uuid,text,text)', '  PERFORM public.community_definer_reset();',
      '  prior := public.blog_scope_clear();'),
    ('public.community_email_check_suppression(uuid,text,text)', $old$  IF NOT FOUND THEN PERFORM public.community_email_feedback_scope_close(); RETURN 'inactive'; END IF;$old$,
      $new$  IF NOT FOUND THEN
    PERFORM public.community_email_feedback_scope_close();
    PERFORM public.blog_scope_restore(prior);
    RETURN 'inactive';
  END IF;
  IF delivery.created_at < public.notification_community_email_since(delivery.tenant_id, delivery.recipient_id) THEN
    UPDATE public.community_email_deliveries SET status = 'skipped', last_error = 'area_disabled', locked_until = NULL WHERE id = p_id;
    PERFORM public.community_email_feedback_scope_close();
    PERFORM public.blog_scope_restore(prior);
    RETURN 'inactive';
  END IF;$new$),
    ('public.community_email_check_suppression(uuid,text,text)', $old$    RETURN 'suppressed';$old$,
      $new$    PERFORM public.blog_scope_restore(prior);
    RETURN 'suppressed';$new$),
    ('public.community_email_check_suppression(uuid,text,text)',
      $old$    PERFORM public.community_email_feedback_scope_close();
    RETURN 'inactive';
  END IF;
  UPDATE public.community_email_deliveries SET feedback_hash$old$,
      $new$    PERFORM public.community_email_feedback_scope_close();
    PERFORM public.blog_scope_restore(prior);
    RETURN 'inactive';
  END IF;
  UPDATE public.community_email_deliveries SET feedback_hash$new$),
    ('public.community_email_check_suppression(uuid,text,text)', $old$  RETURN 'ready';$old$,
      $new$  PERFORM public.blog_scope_restore(prior);
  RETURN 'ready';$new$)
  ) AS p(signature, anchor, replacement) LOOP
    definition := pg_get_functiondef(patch.signature::regprocedure);
    IF length(definition) - length(replace(definition, patch.anchor, '')) <> length(patch.anchor) THEN
      RAISE EXCEPTION 'notification area email: expected one occurrence in % of %', patch.signature, patch.anchor;
    END IF;
    EXECUTE replace(definition, patch.anchor, patch.replacement);
  END LOOP;
END $$;
