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
-- Clear this policy scope at the existing owner-definer entry points.
DO $$
DECLARE signature text; definition text;
  anchor constant text := quote_literal('app.retention_jobs') || ',';
  addition constant text := quote_literal('app.notification_area_lookup') || ',';
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_get_functiondef(signature::regprocedure);
    IF length(definition) - length(replace(definition,anchor,'')) <> length(anchor) THEN
      RAISE EXCEPTION 'expected one owner scope anchor in %',signature;
    END IF;
    EXECUTE replace(definition,anchor,anchor || addition);
  END LOOP;
END $$;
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
  EXECUTE format($p$CREATE POLICY notification_area_producer_lookup ON public.notification_area_preferences FOR SELECT TO %I
    USING (current_setting('app.notification_area_lookup',true)=jsonb_build_array(tenant_id,user_id,area)::text
      OR (user_id=nullif(current_setting('app.user_id',true),'') AND public.account_erase_active()))$p$,current_user);
  EXECUTE format($p$CREATE POLICY notification_area_erase ON public.notification_area_preferences FOR DELETE TO %I
    USING (user_id=nullif(current_setting('app.user_id',true),'') AND public.account_erase_active())$p$,current_user);
END $$;
--> statement-breakpoint
-- The community delivery worker also reads these source rows. Keep the delivery
-- signal and suppress only its in-app projection.
ALTER TABLE public.community_notifications ADD COLUMN in_app boolean NOT NULL DEFAULT true;
CREATE POLICY notification_area_in_app ON public.community_notifications AS RESTRICTIVE FOR SELECT TO harvest_app USING (in_app);
DROP INDEX public.community_chat_notifications_group_idx, public.community_notifications_like_group_idx, public.community_notifications_queue_group_idx;
CREATE UNIQUE INDEX community_chat_notifications_group_idx
  ON public.community_notifications(recipient_id,community_id,kind,target_type,target_id,in_app)
  WHERE kind IN ('chat_mention','chat_reply','dm') AND read_at IS NULL;
CREATE UNIQUE INDEX community_notifications_like_group_idx
  ON public.community_notifications(recipient_id,community_id,target_type,target_id,in_app)
  WHERE kind='like' AND read_at IS NULL;
CREATE UNIQUE INDEX community_notifications_queue_group_idx
  ON public.community_notifications(recipient_id,community_id,in_app)
  WHERE kind='host_queue' AND read_at IS NULL;
--> statement-breakpoint
-- Invoker helper for owner definers. Never expose an arbitrary recipient lookup to the app role.
CREATE FUNCTION public.notification_area_lookup(p_tenant uuid,p_user text,p_area text)
RETURNS public.notification_area_preferences LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE previous text := current_setting('app.notification_area_lookup',true);
  preference public.notification_area_preferences%ROWTYPE;
BEGIN
  PERFORM set_config('app.notification_area_lookup',jsonb_build_array(p_tenant,p_user,p_area)::text,true);
  SELECT * INTO preference FROM public.notification_area_preferences p
    WHERE p.tenant_id=p_tenant AND p.user_id=p_user AND p.area=p_area;
  PERFORM set_config('app.notification_area_lookup',coalesce(previous,''),true);
  RETURN preference;
END $$;
REVOKE ALL ON FUNCTION public.notification_area_lookup(uuid,text,text) FROM PUBLIC, harvest_app;
--> statement-breakpoint
-- Used only by the notice-table insert triggers. Reporting a blocked insert as a skipped
-- row lets the originating action, including any surrounding audit or state change, finish.
CREATE FUNCTION public.notification_area_gate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE payload jsonb := to_jsonb(NEW); category text := TG_ARGV[1]; allowed boolean;
BEGIN
  IF category='crm' THEN
    category := CASE
      WHEN NEW.kind='task_assigned' THEN 'taskAssignments'
      WHEN NEW.kind='ownership_transfer' THEN 'ministryAdministration'
      WHEN NEW.kind IN ('volunteer_assigned','volunteer_changed','volunteer_reminder','volunteer_swap_requested') THEN 'volunteers'
    END;
  END IF;
  allowed := category IS NULL OR coalesce((public.notification_area_lookup(NEW.tenant_id,payload->>TG_ARGV[0],category)).enabled,true);
  IF category='communities' THEN
    NEW.in_app := allowed;
  ELSIF NOT allowed THEN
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
RETURNS timestamptz LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN p.enabled IS FALSE THEN 'infinity'::timestamptz ELSE greatest(p_since,p.updated_at) END
    FROM public.notification_area_lookup(p_tenant,nullif(current_setting('app.user_id',true),''),'communities') p
$$;
REVOKE ALL ON FUNCTION public.notification_announcement_since(uuid,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.notification_announcement_since(uuid,timestamptz) TO harvest_app;
--> statement-breakpoint
-- Group email-only source rows separately from in-app notices so new activity
-- while switched off cannot update a notification that the member can see.
DO $$
DECLARE patch record; definition text;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ('public.community_notify_as(text,uuid,uuid,text,text,text,text,uuid,jsonb)',
      'ON CONFLICT(recipient_id,community_id,kind,target_type,target_id)', 'ON CONFLICT(recipient_id,community_id,kind,target_type,target_id,in_app)',1),
    ('public.community_notify_as(text,uuid,uuid,text,text,text,text,uuid,jsonb)',
      'ON CONFLICT (recipient_id, community_id, target_type, target_id)', 'ON CONFLICT (recipient_id, community_id, target_type, target_id, in_app)',1),
    ('public.community_notify_as(text,uuid,uuid,text,text,text,text,uuid,jsonb)',
      'ON CONFLICT (recipient_id, community_id) WHERE kind = ''host_queue''', 'ON CONFLICT (recipient_id, community_id, in_app) WHERE kind = ''host_queue''',1),
    ('public.community_dm_notify(uuid,uuid,uuid,text,text)',
      'ON CONFLICT (recipient_id, community_id, kind, target_type, target_id)', 'ON CONFLICT (recipient_id, community_id, kind, target_type, target_id, in_app)',1),
    ('public.community_dm_notify_reviewers(uuid,uuid,text,text)',
      'ON CONFLICT (recipient_id, community_id) WHERE kind = ''host_queue''', 'ON CONFLICT (recipient_id, community_id, in_app) WHERE kind = ''host_queue''',1),
    ('public.community_notifications_list(text,integer,boolean)',
      'WHERE x.tenant_id = ctx.o_tenant', 'WHERE x.in_app AND x.tenant_id = ctx.o_tenant',1),
    ('public.community_notifications_list(text,integer,boolean)',
      'WHERE y.tenant_id = ctx.o_tenant', 'WHERE y.in_app AND y.tenant_id = ctx.o_tenant',1),
    ('public.community_notifications_read(text,uuid[],boolean)',
      'WHERE tenant_id = ctx.o_tenant AND community_id = ctx.o_community AND recipient_id = actor',
      'WHERE in_app AND tenant_id = ctx.o_tenant AND community_id = ctx.o_community AND recipient_id = actor',2),
    ('public.community_purge_notifications()',
      $p$WHERE read_at IS NOT NULL AND read_at < now() - interval '90 days'$p$,
      $p$WHERE coalesce(read_at,CASE WHEN NOT in_app THEN updated_at END) < now() - interval '90 days'$p$,1),
    ('public.community_purge_notifications(integer)',
      $p$WHERE read_at < now() - interval '90 days'$p$,
      $p$WHERE coalesce(read_at,CASE WHEN NOT in_app THEN updated_at END) < now() - interval '90 days'$p$,1)
  ) AS p(signature,anchor,replacement,occurrences)
  LOOP
    definition := pg_get_functiondef(patch.signature::regprocedure);
    IF length(definition)-length(replace(definition,patch.anchor,'')) <> patch.occurrences*length(patch.anchor) THEN
      RAISE EXCEPTION 'notification visibility: expected anchor in %',patch.signature;
    END IF;
    EXECUTE replace(definition,patch.anchor,patch.replacement);
  END LOOP;
END $$;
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
