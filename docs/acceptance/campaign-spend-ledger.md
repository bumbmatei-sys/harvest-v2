# Campaign spending in Finance

The [campaign plan](../plans/campaign-page.md#built-once-reused-everywhere) and the founder's 17 December launch request authorize a shared ledger. This server change keeps the existing Budget endpoints and campaign plan. Screens belong to Claude.

## API for the screens

GET `/api/workspaces/[tenantId]/campaigns/[campaignId]/budget` returns the campaign currency, category plan, totals (plannedCents, spentCents, remainingCents, expenseCount), and raisedCents. Amounts are decimal strings in cents. Compare with Finance filtered to that campaign and currency, all dates. A different currency stays separate in Finance. Categories outside the Budget list roll into Other without exposing arbitrary Finance text to viewers.

Only owners and admins receive expenses and raisedCents. Other campaign readers get null for both. Gift income includes direct campaign gifts, fundraiser attribution and signed corrections. Use the existing general gift campaignId or the linked fundraiser. No new payment flow.

The existing expenses POST and /[expenseId] PATCH and DELETE use the ledger. DELETE voids a row with optimistic version checking. Only owners and admins can write expenses. Campaigns manage still permits changes to plan lines.

## Verification and recovery

- [Budget integration](../../tests/integration/cw-budget.test.ts) exercises migration replay under a restricted owner, preserved recorder and version, archive grants, cross-tenant denial and corrected gifts.
- [Finance integration](../../tests/integration/ministry-ledger.test.ts) compares both reads with multiple currencies and a void.
- [Role cases](../../tests/helpers/role-matrix/campaigns.ts) cover expense methods and the budget projection. [Your data](your-data.md) classifies recorder references.
- Migration 0249 preserves the old rows as a read-only archive. Older Finance rows without recorder information remain unattributed. The database owner should reconcile tenant, ID and currency sums before release. On failure roll back the transaction. After new writes, suspend writes and reconcile from the ledger before restoring any earlier writer. The archive alone cannot recover later edits.
- Recheck snapshot ancestry against the merge base after earlier reserved migrations land. Independent review, merge, production migration and deployment require separate approval.
