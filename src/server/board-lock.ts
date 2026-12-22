import { sql } from "drizzle-orm";
import type { Transaction } from "../db/client";

/**
 * Anything that renumbers a project board takes the board's lock first, before it locks any task row, so two drags on one board queue instead of
 * deadlocking. Several boards are locked in one order. An advisory lock, so it holds whatever row security allows the person to lock.
 */
export async function lockBoards(tx: Transaction, ...projectIds: string[]) {
  for (const id of [...new Set(projectIds)].sort()) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`task-board:${id}`}, 0))`);
}
