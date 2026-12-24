ALTER TABLE "followup_cases" ADD COLUMN "due_on" date;--> statement-breakpoint
ALTER TABLE "followup_cases" ADD COLUMN "next_action" text;--> statement-breakpoint
ALTER TABLE "followup_cases" ADD CONSTRAINT "followup_case_next_action" CHECK ("followup_cases"."next_action" in ('call', 'message', 'meet'));--> statement-breakpoint
GRANT SELECT (due_on, next_action) ON public.followup_cases TO harvest_app;--> statement-breakpoint
-- What happens next on a case, and by which day. Owners and admins on any open case, the assigned member on their own. The state, the person on it and
-- the version stay as they are; a change someone else made first is still refused, so a plan is never put on a case that has moved.
CREATE FUNCTION public.followup_plan_case(p_tenant uuid, p_case uuid, p_due date, p_next text, p_version integer) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); actor_role text; c public.followup_cases; manager boolean;
BEGIN
  actor_role := public.followup_actor_role(p_tenant);
  manager := actor_role IN ('owner', 'admin');
  SELECT * INTO c FROM public.followup_cases f WHERE f.tenant_id = p_tenant AND f.id = p_case FOR UPDATE;
  IF NOT FOUND THEN
    IF manager THEN RAISE EXCEPTION 'case not found' USING ERRCODE = 'P0002'; END IF;
    RAISE EXCEPTION 'follow-up access denied' USING ERRCODE = '42501';
  END IF;
  IF NOT manager AND (c.assignee_id IS DISTINCT FROM actor OR c.state IN ('closed', 'withdrawn')) THEN RAISE EXCEPTION 'follow-up access denied' USING ERRCODE = '42501'; END IF;
  IF c.state IN ('closed', 'withdrawn') THEN RAISE EXCEPTION 'case transition is not allowed' USING ERRCODE = '23514'; END IF;
  IF c.version <> p_version THEN RAISE EXCEPTION 'case version conflict' USING ERRCODE = '40001'; END IF;
  UPDATE public.followup_cases f SET due_on = p_due, next_action = p_next WHERE f.tenant_id = p_tenant AND f.id = p_case;
  INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata) VALUES (p_tenant, actor, 'followup.case.plan', p_case::text,
    jsonb_strip_nulls(jsonb_build_object('due', p_due, 'next', p_next)));
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.followup_plan_case(uuid, uuid, date, text, integer) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.followup_plan_case(uuid, uuid, date, text, integer) TO harvest_app;--> statement-breakpoint
-- U07-06: after a minister accepts a ministry's inquiry, its owner or admin may invite them to a team. The account's address is read by the server alone,
-- to address the usual serving invitation; the ministry is shown the name only, and nothing is granted until the minister accepts that invitation.
CREATE FUNCTION public.inquiry_accepted_account(p_tenant uuid, p_inquiry uuid) RETURNS TABLE(account_id text, address text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public.inquiry_church_actor(p_tenant) IS NOT NULL THEN
    RETURN QUERY SELECT u.id, lower(u.email) FROM public.inquiries i JOIN public.minister_profiles m ON m.id = i.minister_id JOIN public.users u ON u.id = m.user_id
      WHERE i.id = p_inquiry AND i.sender_tenant_id = p_tenant AND i.status = 'accepted'
        AND NOT EXISTS (SELECT FROM public.inquiry_blocks b WHERE b.blocker_user_id = m.user_id AND b.blocked_tenant_id = p_tenant);
  END IF;
  PERFORM public.inquiry_close();
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.inquiry_accepted_account(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.inquiry_accepted_account(uuid, uuid) TO harvest_app;--> statement-breakpoint
CREATE TABLE "followup_offers" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"target_id" uuid NOT NULL,
	"title" text NOT NULL,
	"path" text NOT NULL,
	"ministry" text NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answered_at" timestamp with time zone,
	CONSTRAINT "followup_offers_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "followup_offer_kind" CHECK ("followup_offers"."kind" in ('community', 'course', 'plan')),
	CONSTRAINT "followup_offer_status" CHECK ("followup_offers"."status" in ('waiting', 'yes', 'no', 'withdrawn')),
	CONSTRAINT "followup_offer_text" CHECK (length("followup_offers"."title") between 1 and 200 and length("followup_offers"."ministry") between 1 and 200),
	CONSTRAINT "followup_offer_path" CHECK ("followup_offers"."path" ~ '^/(communities|courses|bible/plans)/[a-z0-9/-]+$')
);
--> statement-breakpoint
ALTER TABLE "followup_offers" ADD CONSTRAINT "followup_offers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "followup_offers" ADD CONSTRAINT "followup_offers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "followup_offers" ADD CONSTRAINT "followup_offers_case_fk" FOREIGN KEY ("tenant_id","case_id") REFERENCES "public"."followup_cases"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "followup_offers_once" ON "followup_offers" USING btree ("tenant_id","user_id","kind","target_id");--> statement-breakpoint
CREATE INDEX "followup_offers_case_idx" ON "followup_offers" USING btree ("tenant_id","case_id");--> statement-breakpoint
CREATE INDEX "followup_offers_person_idx" ON "followup_offers" USING btree ("user_id","status");--> statement-breakpoint
ALTER TABLE public.followup_offers ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.followup_offers FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.followup_offers FROM PUBLIC, harvest_app;--> statement-breakpoint
-- U07-01/02. The application role never touches the table; the definers below do, as the migration owner.
DO $$ BEGIN
  EXECUTE pg_catalog.format('CREATE POLICY followup_offers_owner ON public.followup_offers TO %I USING (true) WITH CHECK (true)', current_user);
END $$;--> statement-breakpoint
SELECT public.account_guard_table('public.followup_offers', 'user_id');--> statement-breakpoint
SELECT public.account_guard_table('public.followup_offers', 'created_by');--> statement-breakpoint
-- Who may act on a case's offers: an owner or admin on any case, the assigned member on their own open case. Returns the case's response.
CREATE FUNCTION public.followup_offer_case(p_tenant uuid, p_case uuid) RETURNS public.followup_cases
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); actor_role text; c public.followup_cases;
BEGIN
  actor_role := public.followup_actor_role(p_tenant);
  SELECT * INTO c FROM public.followup_cases f WHERE f.tenant_id = p_tenant AND f.id = p_case FOR SHARE;
  IF actor_role IN ('owner', 'admin') THEN
    IF c.id IS NULL THEN RAISE EXCEPTION 'case not found' USING ERRCODE = 'P0002'; END IF;
  ELSIF c.id IS NULL OR c.assignee_id IS DISTINCT FROM actor OR c.state IN ('closed', 'withdrawn') THEN
    RAISE EXCEPTION 'follow-up access denied' USING ERRCODE = '42501';
  END IF;
  RETURN c;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.followup_offer_case(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
-- Whether a question can be asked from this case (the person has an account, the case is open and follow-up consent stands), and what was asked.
CREATE FUNCTION public.followup_offers_for_case(p_tenant uuid, p_case uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE c public.followup_cases; open boolean;
BEGIN
  c := public.followup_offer_case(p_tenant, p_case);
  open := c.state NOT IN ('closed', 'withdrawn') AND public.followup_consent_effective(p_tenant, c.response_id)
    AND EXISTS (SELECT FROM public.connect_response_subjects s WHERE s.tenant_id = p_tenant AND s.response_id = c.response_id);
  -- Every question this ministry asked the same person, whichever case it came from: each is asked once.
  RETURN jsonb_build_object('canAsk', open, 'offers', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'targetId', o.target_id,
      'title', o.title, 'status', o.status) ORDER BY o.created_at, o.id)
    FROM public.followup_offers o WHERE o.tenant_id = p_tenant AND o.user_id IN
      (SELECT s.user_id FROM public.connect_response_subjects s WHERE s.tenant_id = p_tenant AND s.response_id = c.response_id)), '[]'::jsonb));
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.followup_offers_for_case(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.followup_offers_for_case(uuid, uuid) TO harvest_app;--> statement-breakpoint
-- The server reads the title and address from the ministry's own published things, with the asker's own access, before calling this.
CREATE FUNCTION public.followup_offer_create(p_tenant uuid, p_case uuid, p_kind text, p_target uuid, p_title text, p_path text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(current_setting('app.user_id', true), ''); c public.followup_cases; person text; made uuid;
BEGIN
  c := public.followup_offer_case(p_tenant, p_case);
  IF c.state IN ('closed', 'withdrawn') OR NOT public.followup_consent_effective(p_tenant, c.response_id) THEN
    RAISE EXCEPTION 'follow-up consent is not in effect' USING ERRCODE = '23514';
  END IF;
  SELECT s.user_id INTO person FROM public.connect_response_subjects s WHERE s.tenant_id = p_tenant AND s.response_id = c.response_id;
  IF person IS NULL THEN RAISE EXCEPTION 'this person has no account' USING ERRCODE = '23514'; END IF;
  INSERT INTO public.followup_offers (tenant_id, case_id, user_id, kind, target_id, title, path, ministry, created_by)
    SELECT p_tenant, p_case, person, p_kind, p_target, left(p_title, 200), p_path, left(w.name, 200), actor FROM public.workspaces w WHERE w.tenant_id = p_tenant
    ON CONFLICT (tenant_id, user_id, kind, target_id) DO NOTHING RETURNING id INTO made;
  IF made IS NULL THEN RAISE EXCEPTION 'already asked' USING ERRCODE = '23505'; END IF;
  INSERT INTO public.audit_logs (tenant_id, actor_id, action, target_id, metadata) VALUES (p_tenant, actor, 'followup.offer.ask', p_case::text,
    jsonb_build_object('kind', p_kind, 'target', p_target));
  RETURN made;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.followup_offer_create(uuid, uuid, text, uuid, text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.followup_offer_create(uuid, uuid, text, uuid, text, text) TO harvest_app;--> statement-breakpoint
-- The person's own side: only their rows, only what still waits for an answer.
CREATE FUNCTION public.followup_offers_mine() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'title', o.title, 'ministry', o.ministry) ORDER BY o.created_at, o.id), '[]'::jsonb)
  FROM public.followup_offers o WHERE o.user_id = nullif(current_setting('app.user_id', true), '') AND o.status = 'waiting'
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.followup_offers_mine() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.followup_offers_mine() TO harvest_app;--> statement-breakpoint
-- An answer is given once. It joins and starts nothing: a yes only returns where the person can do that themselves.
CREATE FUNCTION public.followup_offer_answer(p_id uuid, p_yes boolean) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE destination text;
BEGIN
  UPDATE public.followup_offers SET status = CASE WHEN p_yes THEN 'yes' ELSE 'no' END, answered_at = now()
    WHERE id = p_id AND user_id = nullif(current_setting('app.user_id', true), '') AND status = 'waiting' RETURNING path INTO destination;
  IF destination IS NULL THEN RAISE EXCEPTION 'offer not found' USING ERRCODE = 'P0002'; END IF;
  RETURN destination;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.followup_offer_answer(uuid, boolean) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.followup_offer_answer(uuid, boolean) TO harvest_app;--> statement-breakpoint
-- Withdrawing from follow-up takes back the questions not yet answered.
CREATE FUNCTION public.followup_offers_withdraw() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE public.followup_offers SET status = 'withdrawn' WHERE tenant_id = NEW.tenant_id AND case_id = NEW.id AND status = 'waiting';
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.followup_offers_withdraw() FROM PUBLIC;--> statement-breakpoint
CREATE TRIGGER followup_offers_withdraw AFTER UPDATE OF state ON public.followup_cases FOR EACH ROW
  WHEN (NEW.state = 'withdrawn' AND OLD.state IS DISTINCT FROM NEW.state) EXECUTE FUNCTION public.followup_offers_withdraw();--> statement-breakpoint
-- The person's copy and deletion of their account include these questions.
DO $$ DECLARE definition text; patched text; BEGIN
  definition := pg_catalog.pg_get_functiondef('public.account_export()'::regprocedure);
  patched := pg_catalog.replace(definition, $a$SELECT 'personalPins',$a$, $s$SELECT 'ministryQuestions', coalesce(jsonb_agg(to_jsonb(f) - 'user_id' - 'created_by' - 'case_id' - 'tenant_id'), '[]') FROM public.followup_offers f WHERE f.user_id = actor
    UNION ALL SELECT 'personalPins',$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing follow-up offer export anchor'; END IF;
  EXECUTE patched;
  definition := pg_catalog.pg_get_functiondef('public.account_delete(text)'::regprocedure);
  patched := pg_catalog.replace(definition, 'DELETE FROM public.personal_pins WHERE user_id = actor;', $s$DELETE FROM public.followup_offers WHERE user_id = actor;
  UPDATE public.followup_offers SET created_by = NULL WHERE created_by = actor;
  DELETE FROM public.personal_pins WHERE user_id = actor;$s$);
  IF definition = patched THEN RAISE EXCEPTION 'missing follow-up offer deletion anchor'; END IF;
  EXECUTE patched;
END $$;
