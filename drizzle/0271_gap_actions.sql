CREATE TABLE "giving_recurrence_skips" (
	"tenant_id" uuid NOT NULL,
	"recurrence_id" uuid NOT NULL,
	"due_on" date NOT NULL,
	"skipped_by" text,
	"skipped_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "giving_recurrence_skips_tenant_id_recurrence_id_due_on_pk" PRIMARY KEY("tenant_id","recurrence_id","due_on")
);
--> statement-breakpoint
ALTER TABLE "giving_recurrence_skips" ADD CONSTRAINT "giving_recurrence_skips_skipped_by_users_id_fk" FOREIGN KEY ("skipped_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "giving_recurrence_skips" ADD CONSTRAINT "giving_skip_recurrence_fk" FOREIGN KEY ("tenant_id","recurrence_id") REFERENCES "public"."giving_recurrences"("tenant_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- Skipped dates of recurring gifts: the same staff rule as the schedules; written once, never changed.
ALTER TABLE public.giving_recurrence_skips ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.giving_recurrence_skips FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.giving_recurrence_skips FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE POLICY giving_staff ON public.giving_recurrence_skips TO harvest_app
  USING (public.giving_can(tenant_id, 'owner_admin')) WITH CHECK (public.giving_can(tenant_id, 'owner_admin'));--> statement-breakpoint
GRANT SELECT, INSERT ON public.giving_recurrence_skips TO harvest_app;--> statement-breakpoint
-- A schedule that has not started may have its amount or frequency corrected in place (a started one is ended and replaced).
GRANT UPDATE (amount_cents, frequency) ON public.giving_recurrences TO harvest_app;--> statement-breakpoint
-- Deleting a draft that was never published and has no replies: managers only, as every other event change.
CREATE FUNCTION public.events_delete_draft(p_tenant uuid, p_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), '');
  previous_tenant text := current_setting('app.events_tenant', true);
  previous_community text := current_setting('app.community_definer_tenant', true);
  event public.events; outcome text := 'not_found';
BEGIN
  IF actor IS NULL OR p_tenant IS NULL OR p_id IS NULL THEN RETURN outcome; END IF;
  PERFORM set_config('app.events_tenant', p_tenant::text, true);
  PERFORM set_config('app.community_definer_tenant', p_tenant::text, true);
  PERFORM 1 FROM public.workspace_members w WHERE w.tenant_id = p_tenant AND w.user_id = actor FOR SHARE;
  IF public.events_is_manager(p_tenant, actor) THEN
    SELECT * INTO event FROM public.events e WHERE e.tenant_id = p_tenant AND e.id = p_id FOR UPDATE;
    IF event.id IS NULL THEN outcome := 'not_found';
    ELSIF event.status <> 'draft' OR event.published_at IS NOT NULL THEN outcome := 'published';
    ELSIF EXISTS (SELECT FROM public.event_rsvps r WHERE r.tenant_id = p_tenant AND r.event_id = p_id) THEN outcome := 'replies';
    -- A stored cover image is removed by the cleanup worker through its row; deleting the event now would orphan the object.
    ELSIF EXISTS (SELECT FROM public.event_files f WHERE f.tenant_id = p_tenant AND f.event_id = p_id) THEN outcome := 'cover';
    ELSE
      BEGIN
        DELETE FROM public.events WHERE tenant_id = p_tenant AND id = p_id;
        INSERT INTO public.audit_logs(tenant_id, actor_id, action, target_id, metadata)
          VALUES (p_tenant, actor, 'events.delete', p_id::text, jsonb_build_object('eventId', p_id, 'version', event.version));
        outcome := 'ok';
      EXCEPTION WHEN foreign_key_violation THEN outcome := 'in_use';
      END;
    END IF;
  END IF;
  PERFORM set_config('app.events_tenant', coalesce(previous_tenant, ''), true);
  PERFORM set_config('app.community_definer_tenant', coalesce(previous_community, ''), true);
  RETURN outcome;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.events_delete_draft(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.events_delete_draft(uuid, uuid) TO harvest_app;
