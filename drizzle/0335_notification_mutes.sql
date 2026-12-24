-- A switch per kind of notice (founder, 23 Dec 2026). A row here means "do not tell me this": the notice is not written at all. What a person must know
-- (a serving request or shift change for them, security, a decision on their own request) has no switch, and the table refuses to mute it.
-- notification_kind_locked is the one list of what is always told: the table CHECK and the older area switches (0207) both ask it.
-- tenant_id is the ministry for its own kinds and NULL for the person's own (their events).
CREATE FUNCTION public.notification_kind_locked(p_kind text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_kind IN ('volunteer_assigned','volunteer_changed','volunteer_swap_requested','ownership_transfer','social_approved','social_rejected','referral_accepted','referral_declined','community_warning','community_appeal_decision')
$$;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.notification_kind_locked(text) TO PUBLIC;--> statement-breakpoint
CREATE TABLE "notification_mutes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"tenant_id" uuid,
	"kind" text NOT NULL,
	CONSTRAINT "notification_mute_once" UNIQUE NULLS NOT DISTINCT("user_id","tenant_id","kind"),
	CONSTRAINT "notification_mute_kind" CHECK ("notification_mutes"."kind" in ('task_assigned','giving_reminder','volunteer_reminder','serving_accepted','serving_declined','serving_unavailable','doc_mention','doc_reply','doc_assigned','doc_shared','social_requested','referral_sent','referral_withdrawn','event_changed','live_reminder')),
	CONSTRAINT "notification_mute_not_locked" CHECK (NOT public.notification_kind_locked("kind")),
	CONSTRAINT "notification_mute_scope" CHECK (("notification_mutes"."tenant_id" is null) = ("notification_mutes"."kind" in ('event_changed','live_reminder')))
);
--> statement-breakpoint
ALTER TABLE "notification_mutes" ADD CONSTRAINT "notification_mutes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_mutes" ADD CONSTRAINT "notification_mutes_tenant_id_workspaces_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."workspaces"("tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE public.notification_mutes ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.notification_mutes FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.notification_mutes FROM PUBLIC, harvest_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.notification_mutes TO harvest_app;--> statement-breakpoint
-- A row for a ministry is written only by one of its members; what is stored stays readable and removable by its own person.
CREATE POLICY notification_mutes_own ON public.notification_mutes TO harvest_app
  USING (user_id = nullif(current_setting('app.user_id', true), ''))
  WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '') AND (tenant_id IS NULL
    OR EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = notification_mutes.tenant_id AND m.user_id = notification_mutes.user_id)));--> statement-breakpoint
SELECT public.account_guard_table('public.notification_mutes', 'user_id');--> statement-breakpoint
-- One gate for every notice table. It runs after their own guards (the name sorts last) and drops the row when its recipient switched that kind off.
-- TG_ARGV[0] is the recipient column, TG_ARGV[1] the prefix its kinds carry here.
CREATE FUNCTION public.notification_mute_gate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE row_data jsonb := to_jsonb(NEW); recipient text; wanted text; muted boolean; ministry uuid;
BEGIN
  recipient := row_data ->> TG_ARGV[0];
  wanted := CASE WHEN TG_TABLE_NAME = 'event_notices' THEN CASE WHEN row_data ->> 'live_event_id' IS NULL THEN 'event_changed' ELSE 'live_reminder' END
    ELSE TG_ARGV[1] || (row_data ->> 'kind') END;
  ministry := CASE WHEN TG_TABLE_NAME <> 'event_notices' THEN (row_data ->> 'tenant_id')::uuid END;
  PERFORM set_config('app.mute_lookup', recipient, true);
  muted := EXISTS (SELECT 1 FROM public.notification_mutes m WHERE m.user_id = recipient AND m.tenant_id IS NOT DISTINCT FROM ministry AND m.kind = wanted);
  PERFORM set_config('app.mute_lookup', '', true);
  RETURN CASE WHEN muted THEN NULL ELSE NEW END;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.notification_mute_gate() FROM PUBLIC, harvest_app;--> statement-breakpoint
CREATE TRIGGER zz_notification_mute BEFORE INSERT ON public.crm_notifications FOR EACH ROW EXECUTE FUNCTION public.notification_mute_gate('recipient_user_id', '');--> statement-breakpoint
CREATE TRIGGER zz_notification_mute BEFORE INSERT ON public.doc_notifications FOR EACH ROW EXECUTE FUNCTION public.notification_mute_gate('user_id', 'doc_');--> statement-breakpoint
CREATE TRIGGER zz_notification_mute BEFORE INSERT ON public.social_approval_notices FOR EACH ROW EXECUTE FUNCTION public.notification_mute_gate('recipient_user_id', 'social_');--> statement-breakpoint
CREATE TRIGGER zz_notification_mute BEFORE INSERT ON public.church_referral_notices FOR EACH ROW EXECUTE FUNCTION public.notification_mute_gate('recipient_user_id', 'referral_');--> statement-breakpoint
CREATE TRIGGER zz_notification_mute BEFORE INSERT ON public.event_notices FOR EACH ROW EXECUTE FUNCTION public.notification_mute_gate('recipient_user_id', '');--> statement-breakpoint
DO $$ DECLARE definition text; patched text; fn text; marker constant text := '''app.events_tenant''';
  live text := $l$(pg_catalog.current_setting('app.account_erase', true) <> '' AND EXISTS (SELECT 1 FROM public.account_erase_grants g
      WHERE g.token::text = pg_catalog.current_setting('app.account_erase', true) AND g.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')
        AND g.created_at = pg_catalog.now()))$l$;
BEGIN
  EXECUTE format($p$CREATE POLICY notification_mute_lookup ON public.notification_mutes FOR SELECT TO %I USING (user_id = current_setting('app.mute_lookup', true))$p$, current_user);
  EXECUTE format($p$CREATE POLICY account_erase_user_id ON public.notification_mutes TO %I USING (user_id = nullif(current_setting('app.user_id', true), '') AND %s)$p$, current_user, live);
  EXECUTE format($p$CREATE POLICY export_personal_entry ON public.notification_mutes FOR SELECT TO %I
    USING (current_setting('app.account_export', true) = 'on' AND user_id = nullif(current_setting('app.user_id', true), ''))$p$, current_user);
  FOREACH fn IN ARRAY ARRAY['public.blog_scope_clear()', 'public.account_self_reset()', 'public.community_definer_reset()'] LOOP
    definition := pg_catalog.pg_get_functiondef(fn::regprocedure);
    IF pg_catalog.length(definition) - pg_catalog.length(pg_catalog.replace(definition, marker, '')) <> pg_catalog.length(marker) THEN RAISE EXCEPTION 'notification mutes: unexpected body of %', fn; END IF;
    EXECUTE pg_catalog.replace(definition, marker, marker || ',''app.mute_lookup''');
  END LOOP;
  -- A switched-off area never silences what is always told.
  definition := pg_catalog.pg_get_functiondef('public.notification_area_gate()'::regprocedure);
  patched := pg_catalog.replace(definition, 'IF category IS NOT NULL AND',
    'IF category IS NOT NULL AND NOT public.notification_kind_locked(CASE TG_ARGV[1] WHEN ''social'' THEN ''social_'' WHEN ''communities'' THEN ''community_'' ELSE '''' END || coalesce(to_jsonb(NEW)->>''kind'','''')) AND');
  IF definition = patched THEN RAISE EXCEPTION 'missing area gate anchor'; END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, $a$SELECT 'personalPins',$a$, $s$SELECT 'notificationMutes', coalesce(jsonb_agg(to_jsonb(m) - 'user_id'), '[]') FROM public.notification_mutes m WHERE m.user_id = actor
    UNION ALL SELECT 'personalPins',$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing notification mute export anchor'; END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $s$DELETE FROM public.notification_mutes WHERE user_id = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing notification mute deletion anchor'; END IF;
  EXECUTE patched;
END $$;
