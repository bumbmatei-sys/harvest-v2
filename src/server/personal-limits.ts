import "server-only";
import { count, eq, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { personalNotes, personalPrayers, personalReminders } from "../db/schema";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { chargeRateLimit } from "./request-rate-limit";

/** Room enough for anyone's own use, and an end to what one account can store: new items in a day, and items kept. */
export const personalLimits = {
  notes: { day: 200, total: 5000, table: personalNotes },
  prayers: { day: 100, total: 2000, table: personalPrayers },
  reminders: { day: 200, total: 5000, table: personalReminders },
} as const;
export type PersonalKind = keyof typeof personalLimits;

const full = () => new AccessError(429, message("Errors.noRoomForNewItems"));

/** Counts one new item toward the day. Asked before the item's own transaction; a refusal stores nothing. */
export async function chargeNewItem(db: Database, userId: string, kind: PersonalKind, limit: number = personalLimits[kind].day) {
  if ((await chargeRateLimit(db, "personal-new:", `${kind}:${userId}`, limit, 86_400_000, Date.now(), false)).limited) {
    throw new AccessError(429, message("Errors.tooManyNewItemsToday"));
  }
}

/** Inside the item's transaction: one of a person's creations at a time, so two cannot both take the last place. */
export async function requireRoom(tx: Transaction, userId: string, kind: PersonalKind, total: number = personalLimits[kind].total) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`personal-new:${kind}:${userId}`}, 0))`);
  const { table } = personalLimits[kind];
  const [{ kept }] = await tx.select({ kept: count() }).from(table).where(eq(table.userId, userId));
  if (kept >= total) throw full();
}
