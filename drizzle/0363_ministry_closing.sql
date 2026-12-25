-- U10-10 step 1: a ministry that is closing. One row while it closes; the owner's undo removes it. Only the two owner functions (and a restore replay)
-- write it, and public.ministry_closing() is the one question every public read, job and join path asks. Nothing is erased here.
CREATE TABLE "ministry_closings" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_by" text,
	CONSTRAINT "ministry_closings_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id"),
	CONSTRAINT "ministry_closings_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE set null
);
--> statement-breakpoint
ALTER TABLE public.ministry_closings ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.ministry_closings FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.ministry_closings FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT ON public.ministry_closings TO harvest_app;--> statement-breakpoint
CREATE POLICY ministry_closings_member ON public.ministry_closings FOR SELECT TO harvest_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
DO $$ BEGIN
  EXECUTE format('CREATE POLICY ministry_closings_owner ON public.ministry_closings TO %I USING (true) WITH CHECK (true)', current_user);
END $$;--> statement-breakpoint
CREATE FUNCTION public.ministry_closing(p_tenant uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM public.ministry_closings c WHERE c.tenant_id = p_tenant)
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.ministry_closing(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.ministry_closing(uuid) TO harvest_app;--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'harvest_worker') THEN
    GRANT EXECUTE ON FUNCTION public.ministry_closing(uuid) TO harvest_worker;
  END IF;
END $$;--> statement-breakpoint
-- The owner closes or reopens their own ministry by typing its name. The sign-in's age is checked by the app before this is called.
CREATE FUNCTION public.ministry_set_closing(p_tenant uuid, p_name text, p_close boolean) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); stored text; changed bigint;
BEGIN
  IF actor IS NULL OR p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid THEN RETURN 'not_found'; END IF;
  PERFORM 1 FROM public.workspace_members m WHERE m.tenant_id = p_tenant AND m.user_id = actor AND public.access_role(p_tenant, actor, 'settings', m.role_id) = 'owner' FOR SHARE;
  IF NOT FOUND THEN RETURN 'not_owner'; END IF;
  SELECT w.name INTO stored FROM public.workspaces w WHERE w.tenant_id = p_tenant;
  IF stored IS NULL THEN RETURN 'not_found'; END IF;
  IF btrim(coalesce(p_name, '')) IS DISTINCT FROM btrim(stored) THEN RETURN 'wrong_name'; END IF;
  IF p_close THEN
    INSERT INTO public.ministry_closings(tenant_id, closed_by) VALUES (p_tenant, actor) ON CONFLICT (tenant_id) DO NOTHING;
  ELSE
    DELETE FROM public.ministry_closings WHERE tenant_id = p_tenant;
  END IF;
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN CASE WHEN changed = 0 THEN 'unchanged' ELSE 'done' END;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.ministry_set_closing(uuid,text,boolean) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.ministry_set_closing(uuid,text,boolean) TO harvest_app;--> statement-breakpoint
-- The restore record: a restore to before the owner's delete must close the ministry again, and the undo must be replayed after it.
ALTER TABLE public.restore_journal DROP CONSTRAINT restore_journal_kind;--> statement-breakpoint
ALTER TABLE public.restore_journal ADD CONSTRAINT restore_journal_kind CHECK (kind IN ('contact_erased','contact_merged','account_deleted','consent_withdrawn',
    'connect_response_erased','connect_response_withdrawn','referral_withdrawn','referral_erased','contact_restricted','newsletter_list_unsubscribed',
    'newsletter_blocked','community_email_blocked','community_email_off','ministry_member_removed','community_member_removed','community_member_banned',
    'serving_ended','invite_blocked','ministry_closed','ministry_reopened')
    OR kind ~ '^own_[a-z_]+_deleted$');--> statement-breakpoint
CREATE FUNCTION public.restore_journal_ministry() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.restore_journal_add('ministry_closed', NEW.tenant_id, NULL, NEW.tenant_id::text);
  ELSE
    PERFORM public.restore_journal_add('ministry_reopened', OLD.tenant_id, NULL, OLD.tenant_id::text);
  END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.restore_journal_ministry() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER restore_journal_ministry AFTER INSERT OR DELETE ON public.ministry_closings FOR EACH ROW EXECUTE FUNCTION public.restore_journal_ministry();
