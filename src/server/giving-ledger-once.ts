import { sql } from "drizzle-orm";

/**
 * A `with` item named `ledger`: the ministry's giving ledger entries (the columns the gift-versus-reversal figures need), read once.
 *
 * Speed (Phase 8, 14 Dec): the ledger's row-level security check (`giving_can`, a function that looks up the member's access) runs once per row
 * read. Joining the ledger to itself to find each reversal's original gift made Postgres run that check for every pair of rows: 30 demo gifts took
 * 0.25 s, and the cost grows with the square of the ledger. `materialized` keeps the read to one pass, so the check runs once per entry, and the
 * self-join runs on rows already checked. The same rows are visible as before (the same table, the same policy, this ministry only).
 */
export const givingLedgerOnce = (tenant: string) => sql`ledger_rows as materialized (
  select id, kind, reason, correction_of, gift_date, currency, amount_cents from public.giving_ledger_entries where tenant_id=${tenant}::uuid),
  -- counted_on is the rule of giving-day.ts: a correction on its gift's day, a refund on its own.
  ledger as (
    select r.*, case when r.kind='reversal' and r.reason is distinct from 'refunded' then coalesce(o.gift_date, r.gift_date) else r.gift_date end as counted_on
    from ledger_rows r left join ledger_rows o on r.kind='reversal' and o.id=r.correction_of)`;
