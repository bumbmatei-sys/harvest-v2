-- Speed (26 Dec 2026): with 20,000 gifts, giving_can ran once for every row read (about 6 s for one read; Home reads the ledger three times). The
-- same rule is now asked once per query: a row is read when it is the ministry in hand's AND the person may see that ministry's gifts, which is exactly
-- what giving_can(tenant_id, 'owner_admin') answered row by row. A sub-select that does not look at the row is evaluated once. Who may read is
-- unchanged, and so is every write check. Because the sub-select runs once, never change app.* inside a query that reads these tables.
ALTER POLICY giving_ledger_read ON public.giving_ledger_entries USING (
  tenant_id = (SELECT nullif(current_setting('app.tenant_id', true), '')::uuid)
  AND (SELECT public.giving_can(nullif(current_setting('app.tenant_id', true), '')::uuid, 'owner_admin')));--> statement-breakpoint
ALTER POLICY giving_contact_links_staff ON public.giving_contact_links USING (
  tenant_id = (SELECT nullif(current_setting('app.tenant_id', true), '')::uuid)
  AND (SELECT public.giving_can(nullif(current_setting('app.tenant_id', true), '')::uuid, 'owner_admin')));--> statement-breakpoint
ALTER POLICY fundraising_pledges_staff ON public.fundraising_pledges USING (
  tenant_id = (SELECT nullif(current_setting('app.tenant_id', true), '')::uuid)
  AND (SELECT public.giving_can(nullif(current_setting('app.tenant_id', true), '')::uuid, 'owner_admin')));
