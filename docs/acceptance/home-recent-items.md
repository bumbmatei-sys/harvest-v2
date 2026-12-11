# Home recent items and community pictures

Migration [0188](../../drizzle/0188_home_recent_items.sql) adds a per-member record of recently opened items. Home keeps the latest 20 and resolves each reference through the source item's permissions. Membership removal cascades to the history. CRM erasure removes the erased contact from everyone's history in the same transaction. The migration also adds private community picture upload metadata and a reference from the community.

Both tables use forced RLS. The application role reads and writes only recent rows matching the session user and ministry, and its only update grant is for `opened_at`. The erasure trigger uses a migration-owner policy scoped to that tenant's contact rows and clears its temporary scope after the delete. Community picture records are staff-scoped. A database trigger checks that the referenced picture belongs to the same ministry and community and is ready and current.

[Home activity integration tests](../../tests/integration/home-activity.test.ts) cover the 20-item limit, owner-only picture selection, same-tenant and ready-picture checks, per-member history, permission loss, erasure and membership cleanup. [Home overview integration tests](../../tests/integration/home-overview.test.ts) cover tenant and feature permissions for Home summaries.

This schema adds no public browsing history, ministry-wide activity tracking or external image publication. This record authorizes no production migration or deployment.
