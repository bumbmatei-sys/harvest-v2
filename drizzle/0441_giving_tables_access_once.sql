-- Speed (1 Jan 2027): expenses, recurring gifts, receipt numbers and statement lines still asked giving_can once for every row read (5,000 expenses: 1.1 s).
-- The rule is now asked once per query, as 0423 did for the gift ledger: the row is the ministry in hand's AND the person may see that ministry's gifts.
-- Only USING changes, so what may be written is still checked as before. Never change app.* inside a query that reads these tables.
ALTER POLICY ministry_expenses_finance ON public.ministry_expenses USING (
  tenant_id = (SELECT nullif(current_setting('app.tenant_id', true), '')::uuid)
  AND (SELECT public.giving_can(nullif(current_setting('app.tenant_id', true), '')::uuid, 'owner_admin')));--> statement-breakpoint
ALTER POLICY giving_staff ON public.giving_recurrences USING (
  tenant_id = (SELECT nullif(current_setting('app.tenant_id', true), '')::uuid)
  AND (SELECT public.giving_can(nullif(current_setting('app.tenant_id', true), '')::uuid, 'owner_admin')));--> statement-breakpoint
ALTER POLICY giving_staff ON public.giving_receipt_numbers USING (
  tenant_id = (SELECT nullif(current_setting('app.tenant_id', true), '')::uuid)
  AND (SELECT public.giving_can(nullif(current_setting('app.tenant_id', true), '')::uuid, 'owner_admin')));--> statement-breakpoint
ALTER POLICY giving_statement_read ON public.giving_statement_rows USING (
  tenant_id = (SELECT nullif(current_setting('app.tenant_id', true), '')::uuid)
  AND (SELECT public.giving_can(nullif(current_setting('app.tenant_id', true), '')::uuid, 'owner_admin')));--> statement-breakpoint
ALTER POLICY giving_statement_confirm ON public.giving_statement_rows USING (
  tenant_id = (SELECT nullif(current_setting('app.tenant_id', true), '')::uuid)
  AND (SELECT public.giving_can(nullif(current_setting('app.tenant_id', true), '')::uuid, 'owner_admin'))
  AND expires_at > statement_timestamp());--> statement-breakpoint
ALTER POLICY giving_statement_discard ON public.giving_statement_rows USING (
  tenant_id = (SELECT nullif(current_setting('app.tenant_id', true), '')::uuid)
  AND (SELECT public.giving_can(nullif(current_setting('app.tenant_id', true), '')::uuid, 'owner_admin'))
  AND gift_id IS NULL);
