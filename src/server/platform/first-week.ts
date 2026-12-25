import { sql } from "drizzle-orm";
import type { Database } from "../../db/client";
import { withUser } from "../tenancy";

/** The totals report is built but off. Only `enabled` opens it, in every environment; turn on only after the privacy review (docs/setup/switches.md). */
export const totalsReportEnabled = (env: Record<string, string | undefined> = process.env) => env.HARVEST_TOTALS_REPORT === "enabled";

/** A count of 10 or more, or a group too small to show (`few`), or a number that would let such a group be worked out (`hidden`). */
export type Cell = number | "few" | "hidden";
export type FirstWeekTotals = {
  months: { month: string; ministries: { created: Cell; firstDone: Cell; nextDone: Cell; hid: Cell; steps: Record<string, Cell> }; people: { accounts: Cell; finished: Cell; skipped: Cell }; unfinished: Record<"type" | "goal" | "name" | "plan", Cell> }[];
};

/** Counts only, each month counted once and stored. The database function checks the active staff role, suppresses small groups and writes the staff audit row. */
export function firstWeekTotals(db: Database, userId: string) {
  return withUser(db, userId, async (tx) => (await tx.execute<{ totals: FirstWeekTotals }>(sql`select public.platform_first_week_totals() as totals`)).rows[0].totals);
}
