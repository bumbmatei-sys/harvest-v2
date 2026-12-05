CREATE TABLE "notification_area_preferences" (
	"tenant_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"area" text NOT NULL,
	"enabled" boolean NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_area_preferences_tenant_id_user_id_area_pk" PRIMARY KEY("tenant_id","user_id","area"),
	CONSTRAINT "notification_area_known" CHECK ("notification_area_preferences"."area" in ('communities','office','social','taskAssignments','volunteers','ministryAdministration'))
);
--> statement-breakpoint
ALTER TABLE "notification_area_preferences" ADD CONSTRAINT "notification_area_preferences_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_area_preferences" ADD CONSTRAINT "notification_area_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notification_area_prefs_account" ON "notification_area_preferences" USING btree ("user_id");
--> statement-breakpoint
ALTER TABLE public.notification_area_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_area_preferences FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_area_preferences FROM PUBLIC, harvest_app;
GRANT SELECT, INSERT, UPDATE ON public.notification_area_preferences TO harvest_app;
CREATE POLICY notification_area_own ON public.notification_area_preferences TO harvest_app
  USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid
    AND user_id=nullif(current_setting('app.user_id',true),'')
    AND EXISTS (SELECT FROM public.workspace_members m
      WHERE m.tenant_id=notification_area_preferences.tenant_id AND m.user_id=notification_area_preferences.user_id))
  WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid
    AND user_id=nullif(current_setting('app.user_id',true),'')
    AND EXISTS (SELECT FROM public.workspace_members m
      WHERE m.tenant_id=notification_area_preferences.tenant_id AND m.user_id=notification_area_preferences.user_id));
DO $$ BEGIN
  EXECUTE format('CREATE POLICY notification_area_producer_lookup ON public.notification_area_preferences FOR SELECT TO %I USING (true)',current_user);
  EXECUTE format($p$CREATE POLICY notification_area_erase ON public.notification_area_preferences FOR DELETE TO %I
    USING (user_id=nullif(current_setting('app.user_id',true),'') AND public.account_erase_active())$p$,current_user);
END $$;
--> statement-breakpoint
-- Used only by the notice-table insert triggers. Reporting a blocked insert as a skipped
-- row lets the originating action, including any surrounding audit or state change, finish.
CREATE FUNCTION public.notification_area_gate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE payload jsonb := to_jsonb(NEW); category text := TG_ARGV[1];
BEGIN
  IF category='crm' THEN
    category := CASE
      WHEN NEW.kind='task_assigned' THEN 'taskAssignments'
      WHEN NEW.kind='ownership_transfer' THEN 'ministryAdministration'
      WHEN NEW.kind IN ('volunteer_assigned','volunteer_changed','volunteer_reminder','volunteer_swap_requested') THEN 'volunteers'
    END;
  END IF;
  IF category IS NOT NULL AND EXISTS (SELECT FROM public.notification_area_preferences p
    WHERE p.tenant_id=NEW.tenant_id AND p.user_id=payload->>TG_ARGV[0] AND p.area=category AND NOT p.enabled) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.notification_area_gate() FROM PUBLIC, harvest_app;
CREATE TRIGGER notification_area_gate BEFORE INSERT ON public.community_notifications
  FOR EACH ROW EXECUTE FUNCTION public.notification_area_gate('recipient_id','communities');
CREATE TRIGGER notification_area_gate BEFORE INSERT ON public.doc_notifications
  FOR EACH ROW EXECUTE FUNCTION public.notification_area_gate('user_id','office');
CREATE TRIGGER notification_area_gate BEFORE INSERT ON public.social_approval_notices
  FOR EACH ROW EXECUTE FUNCTION public.notification_area_gate('recipient_user_id','social');
CREATE TRIGGER notification_area_gate BEFORE INSERT ON public.crm_notifications
  FOR EACH ROW EXECUTE FUNCTION public.notification_area_gate('recipient_user_id','crm');
--> statement-breakpoint
-- Announcements are projected from posts instead of inserted. The viewer can ask only
-- for their own announcement cutoff. A re-enable starts a fresh window.
CREATE FUNCTION public.notification_announcement_since(p_tenant uuid,p_since timestamptz)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce((SELECT CASE WHEN p.enabled THEN greatest(p_since,p.updated_at) ELSE 'infinity'::timestamptz END
    FROM public.notification_area_preferences p
    WHERE p.tenant_id=p_tenant AND p.user_id=nullif(current_setting('app.user_id',true),'') AND p.area='communities'),p_since)
$$;
REVOKE ALL ON FUNCTION public.notification_announcement_since(uuid,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.notification_announcement_since(uuid,timestamptz) TO harvest_app;
--> statement-breakpoint
DO $$
DECLARE definition text; anchor text;
BEGIN
  definition := pg_get_functiondef('public.community_notifications_list(text,integer,boolean)'::regprocedure);
  anchor := 'v_since := coalesce(m.notifications_seen_at, m.joined_at, m.created_at);';
  IF length(definition)-length(replace(definition,anchor,'')) <> length(anchor) THEN
    RAISE EXCEPTION 'community_notifications_list: expected one cutoff';
  END IF;
  EXECUTE replace(definition,anchor,$a$v_since := public.notification_announcement_since(ctx.o_tenant,coalesce(m.notifications_seen_at,m.joined_at,m.created_at));$a$);
  definition := pg_get_functiondef('public.account_delete(text)'::regprocedure);
  anchor := '  DELETE FROM public.crm_notification_preferences WHERE user_id = actor;';
  IF length(definition)-length(replace(definition,anchor,'')) <> length(anchor) THEN
    RAISE EXCEPTION 'account_delete: expected one notification preference anchor';
  END IF;
  EXECUTE replace(definition,anchor,anchor || E'\n  DELETE FROM public.notification_area_preferences WHERE user_id = actor;');
END $$;
