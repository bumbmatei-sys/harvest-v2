# Connect ministry-wide lists (M4b server, migration 0224)

Server support for the phone Connect screens (founder choice 4 Dec, approved 10 Dec). Draft; not merged, deployed or activated.

## What it adds

- `GET /api/workspaces/[tenantId]/connect/links` (`listMinistryConnectLinks`): every QR code and link across the ministry's live (unarchived) campaigns, newest first. Same permission and row policy as the per-campaign links read (`campaigns:read`: owner, admin, member, viewer). Keyset paging (default 50, max 200, opaque `cursor`), `total` for the same filter, optional `status` and `q` (label, public title or campaign name). Organizers also get the live campaigns and published form versions for the new-link form. `getMinistryConnectLink` opens one link by id through the per-campaign organizer read (`campaigns:write`).
- `GET /api/workspaces/[tenantId]/connect/responses` (`listMinistryConnectResponses`): response metadata across every campaign, newest first, read only through the new definer `read_connect_responses_ministry` (0224). Same visibility as the per-campaign pending read (HC-DEC2): owner/admin only; members, viewers, outsiders and forged tenant contexts get the same 403. Pending and associated rows (optional `status`), never erased tombstones. Metadata only: no preferred name, contact method, answers, submission key or CRM link. Each page writes one `connect.responses.read` audit row (`{count, status}`) in the same transaction.

## Not done, and why

- **Visits per link:** not stored. The only scan counter (`campaign_scan_days`, synthetic intake only) is per campaign and day. No tracking was added; `visits` is always `null`.
- **"Reviewed" response status:** no acceptance record defines it (`docs/acceptance/hc-*.md`), so it was not added.
- **Decrypt audit:** neither list decrypts anything, so no `connect_contact_decrypt_audit` row is due; tests assert none is written. A response detail that shows answers needs its own audited decrypt capability (not built).

## Migration 0224

One `SECURITY DEFINER` function (pinned `search_path`, not executable by PUBLIC or the worker). It reads through the existing tenant-keyed owner policies and sets no `app.*` setting, so the reset helpers are unchanged. No table, column or policy, so your-data coverage is unchanged. Second `drizzle-kit generate`: "No schema changes".

## Tests

`tests/integration/connect-ministry-lists.test.ts` (roles, cross-tenant, forged context, paging, filters, audit rows, no decrypt, routes) and a restricted-owner case in `tests/integration/hc-dec2-owner.test.ts`.
