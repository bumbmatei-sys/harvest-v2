-- Founder decision 1 Dec 2026 (docs/decisions/crm-inactivity-review-2026-12-01.md): CRM people are kept until the ministry
-- erases them, with no automatic deletion, and EVERY live CRM contact with no activity for 24 months is flagged for review,
-- not only Connect-verified ones. This widens the 0160 `verified_contact_review` rule in place: one review row per live
-- contact, the same sweep and the same activity sources. Nothing here deletes a contact or schedules a sweep.
ALTER TABLE "retention_contact_reviews" ALTER COLUMN "verified_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "retention_contact_reviews" ADD COLUMN "flagged_at" timestamp with time zone;--> statement-breakpoint
DO $$
BEGIN
  PERFORM set_config('app.retention_jobs','on',true);
  -- A flag raised before this migration has no recorded start; the migration time is the earliest we can vouch for.
  UPDATE public.retention_contact_reviews SET flagged_at = now() WHERE review_due AND flagged_at IS NULL;
  PERFORM set_config('app.retention_jobs','',true);
END $$;--> statement-breakpoint
ALTER TABLE "retention_contact_reviews" ADD CONSTRAINT "retention_contact_review_flag" CHECK ("retention_contact_reviews"."review_due" = ("retention_contact_reviews"."flagged_at" is not null));--> statement-breakpoint
-- `flagged_at` follows `review_due` on every write path (the sweep, Connect verification and the merge hook from 0160),
-- so none of those functions has to change: raised now, kept while the flag stays up, cleared when it drops.
CREATE FUNCTION public.retention_contact_review_stamp() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  NEW.flagged_at := CASE WHEN NOT NEW.review_due THEN NULL
    WHEN TG_OP = 'UPDATE' AND OLD.review_due THEN OLD.flagged_at
    ELSE now() END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.retention_contact_review_stamp() FROM PUBLIC, harvest_app;
CREATE TRIGGER retention_contact_review_stamp BEFORE INSERT OR UPDATE ON public.retention_contact_reviews
  FOR EACH ROW EXECUTE FUNCTION public.retention_contact_review_stamp();
--> statement-breakpoint
-- Every new live contact gets a review row in the inserting transaction. Statement-level, so an import of many people
-- runs the scope reset once. Erasure still removes the row through 0160's retention_forget_erased_contact.
-- It fires inside every writer that creates people (imports, forms, Connect, newsletter, ads), so it clears the app.*
-- flags it saves and restores every one of them, the retention flag included, before it returns. It reads only the
-- inserted rows and writes only review rows.
CREATE FUNCTION public.retention_track_new_contacts() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior jsonb;
BEGIN
  prior := public.blog_scope_clear();
  PERFORM set_config('app.retention_jobs','on',true);
  INSERT INTO public.retention_contact_reviews(tenant_id, contact_id)
    SELECT added.tenant_id, added.id FROM added WHERE added.erased_at IS NULL
  ON CONFLICT (tenant_id, contact_id) DO NOTHING;
  PERFORM public.blog_scope_restore(prior);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.retention_track_new_contacts() FROM PUBLIC, harvest_app;
CREATE TRIGGER retention_track_new_contacts AFTER INSERT ON public.contacts
  REFERENCING NEW TABLE AS added FOR EACH STATEMENT
  EXECUTE FUNCTION public.retention_track_new_contacts();
--> statement-breakpoint
DO $$
BEGIN
  PERFORM set_config('app.retention_jobs','on',true);
  INSERT INTO public.retention_contact_reviews(tenant_id, contact_id)
    SELECT tenant_id, id FROM public.contacts WHERE erased_at IS NULL
  ON CONFLICT (tenant_id, contact_id) DO NOTHING;
  PERFORM set_config('app.retention_jobs','',true);
END $$;
--> statement-breakpoint
-- The 0160 activity rule, unchanged, as one helper so the sweep and the owner/admin review list cannot disagree:
-- contact changes, Connect verification, consent activity, CRM notes, tasks, associations and source events.
-- Invoker rights: it reads only through the caller's policies (the retention scope in both callers).
CREATE FUNCTION public.retention_contact_last_activity(p_tenant uuid, p_contact uuid, p_updated_at timestamptz, p_verified_at timestamptz)
RETURNS timestamptz LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT greatest(p_updated_at, p_verified_at,
    (SELECT max(greatest(n.occurred_at,n.recorded_at)) FROM public.contact_consents n WHERE (n.tenant_id,n.contact_id) = (p_tenant,p_contact) AND n.redacted_at IS NULL),
    (SELECT max(n.updated_at) FROM public.crm_notes n WHERE (n.tenant_id,n.contact_id) = (p_tenant,p_contact)),
    (SELECT max(n.updated_at) FROM public.crm_tasks n WHERE (n.tenant_id,n.contact_id) = (p_tenant,p_contact)),
    (SELECT max(greatest(n.occurred_at,n.created_at)) FROM public.crm_associations n WHERE (n.tenant_id,n.contact_id) = (p_tenant,p_contact) AND n.redacted_at IS NULL),
    (SELECT max(n.occurred_at) FROM public.contact_source_events n WHERE (n.tenant_id,n.contact_id) = (p_tenant,p_contact) AND n.reverted_at IS NULL))
$$;
REVOKE ALL ON FUNCTION public.retention_contact_last_activity(uuid,uuid,timestamptz,timestamptz) FROM PUBLIC, harvest_app;
--> statement-breakpoint
-- Patch the sweep to use the helper. The candidate source (every review row, now every live contact), the
-- 24-month threshold, the two-way flip and the row locking are unchanged.
DO $$
DECLARE def text; head text; tail text; from_at integer; to_at integer;
  opening constant text := 'greatest(c.updated_at, r.verified_at,';
  closing constant text := ') <= now() - interval ''24 months'' AS due) activity';
  helper constant text := 'public.retention_contact_last_activity(c.tenant_id, c.id, c.updated_at, r.verified_at';
BEGIN
  def := pg_get_functiondef('public.retention_rule_batch(text,integer)'::regprocedure);
  IF (length(def) - length(replace(def, opening, ''))) / length(opening) <> 1
    OR (length(def) - length(replace(def, closing, ''))) / length(closing) <> 1 THEN
    RAISE EXCEPTION 'Expected one contact review activity expression';
  END IF;
  from_at := strpos(def, opening);
  to_at := strpos(def, closing);
  IF to_at < from_at THEN RAISE EXCEPTION 'Expected the activity expression before its threshold'; END IF;
  head := left(def, from_at - 1);
  tail := substr(def, to_at);
  IF strpos(substr(def, from_at, to_at - from_at), 'public.crm_associations') = 0 THEN
    RAISE EXCEPTION 'Expected the 0160 activity sources';
  END IF;
  EXECUTE head || helper || tail;
END $$;
--> statement-breakpoint
-- Owner/admin review list for one ministry: flagged, live contacts whose recorded activity is still 24 months old,
-- oldest activity first. Name only: no email, phone or other detail. The membership check uses the caller's own
-- tenant and user settings (as crm_consent_evidence does) before the retention scope is opened for the read.
CREATE FUNCTION public.crm_inactive_contacts(p_tenant uuid, p_limit integer, p_offset integer)
RETURNS TABLE(contact_id uuid, name text, last_activity_at timestamptz, flagged_at timestamptz, total integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := nullif(pg_catalog.current_setting('app.user_id', true), '');
  scope text := nullif(pg_catalog.current_setting('app.tenant_id', true), '');
  prior jsonb;
BEGIN
  IF actor IS NULL OR scope IS NULL OR p_tenant IS NULL OR p_tenant IS DISTINCT FROM scope::uuid
    OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 1000000 THEN
    RAISE insufficient_privilege;
  END IF;
  IF NOT EXISTS (SELECT FROM public.workspace_members m WHERE m.tenant_id = p_tenant
    AND m.user_id = actor AND public.access_role(m.tenant_id, m.user_id, 'owner_admin', m.role_id) IN ('owner', 'admin')) THEN
    RAISE insufficient_privilege;
  END IF;
  prior := public.blog_scope_clear();
  PERFORM public.account_self_reset();
  PERFORM public.community_definer_reset();
  PERFORM pg_catalog.set_config('app.retention_jobs','on',true);
  -- A page past the end still returns one row (null contact) carrying the total.
  RETURN QUERY
    WITH due AS MATERIALIZED (
      SELECT f.* FROM (
        SELECT c.id, c.name, public.retention_contact_last_activity(c.tenant_id, c.id, c.updated_at, r.verified_at) AS last_activity, r.flagged_at
        FROM public.retention_contact_reviews r
        JOIN public.contacts c ON (c.tenant_id, c.id) = (r.tenant_id, r.contact_id)
        WHERE r.tenant_id = p_tenant AND r.review_due AND c.erased_at IS NULL
      ) f WHERE f.last_activity <= now() - interval '24 months'
    ), page AS (
      SELECT * FROM due ORDER BY due.last_activity, due.id LIMIT p_limit OFFSET p_offset
    )
    SELECT page.id, page.name, page.last_activity, page.flagged_at, (SELECT count(*)::integer FROM due)
    FROM (SELECT 1) AS one LEFT JOIN page ON true
    ORDER BY page.last_activity, page.id;
  PERFORM pg_catalog.set_config('app.retention_jobs','',true);
  PERFORM public.blog_scope_restore(prior - 'app.retention_jobs');
  RETURN;
END $$;
REVOKE ALL ON FUNCTION public.crm_inactive_contacts(uuid,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.crm_inactive_contacts(uuid,integer,integer) TO harvest_app;
