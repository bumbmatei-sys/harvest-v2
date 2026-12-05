# Ministry ledger expense records

Migration [0195](../../drizzle/0195_ministry_expenses.sql) adds tenant-scoped, manually recorded expenses with currency, transaction date, category, optional note and optional campaign reference. The campaign foreign key includes the tenant. Create requests are retry-safe through a tenant idempotency key and request fingerprint. Changes advance a version. Once voided, an expense remains available for review and contributes zero to expense totals. Ledger income uses the existing signed gift and reversal entries.

Forced RLS uses the existing `giving_can(tenant_id, 'owner_admin')` check. Staff guards apply to ledger reads and writes, and a giving collaborator grant alone does not authorize this ledger. The app role has column-limited updates and no delete. The trigger rejects creation in a voided state, invalid version transitions, edits to voided rows and combined void-and-edit changes. The service records successful expense writes and CSV exports in the existing audit log.

[Ministry ledger integration tests](../../tests/integration/ministry-ledger.test.ts) exercise the HTTP routes, direct database role, tenant and campaign isolation, idempotency, version conflicts, permanent voids, currency-separated totals, signed gifts and reversals, and audit rows. The [ledger browser test](../../tests/e2e/giving-ledger.spec.ts) covers the expense and CSV workflow.

This migration activates no payment provider, live money movement, bank integration or outbound delivery. It does not reconcile expenses to campaign budget records. This record authorizes no production migration or deployment.
