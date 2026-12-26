-- "Leave course" (founder, 25 Dec 2026). Leaving ends the person's own free access (the grant is revoked, which stays final) and marks the enrolment
-- left; progress and lesson notes are not touched. Joining again, while the course is still open to them, clears the mark and adds a new grant, so the
-- one-free-grant index now covers only grants still in force. A course grant is only ever the person's own free enrolment (entitlement_catalog_link),
-- so no ministry decision is undone by joining again. Community access is a different grant and is not touched.
DROP INDEX "entitlement_free_enrolment_idx";--> statement-breakpoint
ALTER TABLE "catalog_enrolments" ADD COLUMN "left_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "entitlement_free_enrolment_idx" ON "entitlements" USING btree ("tenant_id","catalog_item_id","user_id") WHERE "entitlements"."source" = 'free_enrolment' and "entitlements"."revoked_at" is null;--> statement-breakpoint
-- Joining again: the same 'enrol' step as before, which now also revives a left enrolment. Nothing else in catalog_access changes.
DO $$
DECLARE def text; patched text;
  anchor constant text := $old$VALUES(item.tenant_id,item.id,actor)
        ON CONFLICT DO NOTHING;$old$;
  added constant text := $new$VALUES(item.tenant_id,item.id,actor)
        ON CONFLICT (tenant_id,item_id,user_id) DO UPDATE SET left_at=NULL WHERE catalog_enrolments.left_at IS NOT NULL;$new$;
BEGIN
  def := pg_catalog.pg_get_functiondef('public.catalog_access(text,text,uuid)'::regprocedure);
  patched := pg_catalog.replace(def, anchor, added);
  IF pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(added) - pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'catalog_access: expected exactly one enrolment insert';
  END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
-- A ministry's progress summary counts the people who are learning now: someone who left is in neither the enrolled count nor a lesson's count.
DO $$
DECLARE def text; patched text; pair text[];
BEGIN
  def := pg_catalog.pg_get_functiondef('public.catalog_progress_summary_scoped(uuid,uuid)'::regprocedure);
  FOREACH pair SLICE 1 IN ARRAY ARRAY[
    ARRAY['FROM public.catalog_enrolments e WHERE e.tenant_id = p_tenant AND e.item_id = p_item;',
          'FROM public.catalog_enrolments e WHERE e.tenant_id = p_tenant AND e.item_id = p_item AND e.left_at IS NULL;'],
    ARRAY[$old$AND p.lesson_id = l.id) AS n$old$, $new$AND p.lesson_id = l.id AND NOT EXISTS (SELECT FROM public.catalog_enrolments g
        WHERE g.tenant_id = p.tenant_id AND g.item_id = p.item_id AND g.user_id = p.user_id AND g.left_at IS NOT NULL)) AS n$new$]] LOOP
    patched := pg_catalog.replace(def, pair[1], pair[2]);
    IF pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(pair[2]) - pg_catalog.length(pair[1]) THEN
      RAISE EXCEPTION 'catalog_progress_summary_scoped: unexpected body';
    END IF;
    def := patched;
  END LOOP;
  EXECUTE def;
END $$;--> statement-breakpoint
-- The person's own export says when they left.
DO $$
DECLARE def text; patched text;
  anchor constant text := $old$'enrolledAt', e.enrolled_at) x FROM public.catalog_enrolments e$old$;
  added constant text := $new$'enrolledAt', e.enrolled_at, 'leftAt', e.left_at) x FROM public.catalog_enrolments e$new$;
BEGIN
  def := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(def, anchor, added);
  IF pg_catalog.length(patched) - pg_catalog.length(def) <> pg_catalog.length(added) - pg_catalog.length(anchor) THEN
    RAISE EXCEPTION 'account_export: expected exactly one enrolment projection';
  END IF;
  EXECUTE patched;
END $$;--> statement-breakpoint
-- The owner may record a leave the same way it records an enrolment, and only as the person who left.
DO $$ BEGIN
  EXECUTE format($p$CREATE POLICY catalog_leave_audit ON public.audit_logs FOR INSERT TO %I
    WITH CHECK (tenant_id = nullif(current_setting('app.catalog_tenant', true), '')::uuid AND action = 'catalog.leave'
      AND actor_id = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
END $$;--> statement-breakpoint
-- Only the person themselves leaves (app.user_id; no parameter names anyone else). Works whether or not the course can still be seen, and twice is the
-- same as once. False for someone who never joined this course.
CREATE FUNCTION public.catalog_leave(p_slug text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE actor text := nullif(pg_catalog.current_setting('app.user_id', true), ''); v_tenant uuid; v_item uuid; result boolean := false;
BEGIN
  PERFORM public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM pg_catalog.set_config('app.user_id', coalesce(actor, ''), true);
  PERFORM pg_catalog.set_config('app.catalog_tenant', '', true);
  PERFORM pg_catalog.set_config('app.catalog_learner_tenant', '', true);
  PERFORM pg_catalog.set_config('app.catalog_my_notes', '', true);
  PERFORM pg_catalog.set_config('app.catalog_progress_tenant', '', true);
  PERFORM public.community_definer_reset();
  IF actor IS NULL OR NOT public.account_lock_present(actor) THEN RETURN false; END IF;
  PERFORM pg_catalog.set_config('app.catalog_slug', coalesce(p_slug, ''), true);
  SELECT i.tenant_id, i.id INTO v_tenant, v_item FROM public.catalog_items i WHERE i.slug = p_slug AND i.kind = 'course';
  IF v_tenant IS NOT NULL THEN
    PERFORM pg_catalog.set_config('app.catalog_tenant', v_tenant::text, true);
    PERFORM 1 FROM public.catalog_enrolments e WHERE e.tenant_id = v_tenant AND e.item_id = v_item AND e.user_id = actor FOR UPDATE;
    IF FOUND THEN
      result := true;
      UPDATE public.entitlements g SET revoked_at = now(), revoked_by = actor, reason = 'left'
        WHERE g.tenant_id = v_tenant AND g.catalog_item_id = v_item AND g.user_id = actor AND g.revoked_at IS NULL;
      UPDATE public.catalog_enrolments e SET left_at = now()
        WHERE e.tenant_id = v_tenant AND e.item_id = v_item AND e.user_id = actor AND e.left_at IS NULL;
      IF FOUND THEN
        INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id) VALUES (v_tenant, actor, 'catalog.leave', v_item::text);
      END IF;
    END IF;
  END IF;
  PERFORM pg_catalog.set_config('app.catalog_slug', '', true);
  PERFORM pg_catalog.set_config('app.catalog_tenant', '', true);
  RETURN result;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.catalog_leave(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.catalog_leave(text) TO harvest_app;
