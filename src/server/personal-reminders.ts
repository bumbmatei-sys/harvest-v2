import "server-only";
import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { personalReminders as reminders } from "../db/schema";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { requireAccount } from "./account-lock";
import { chargeNewItem, requireRoom } from "./personal-limits";
import { withUser } from "./tenancy";

const id = z.string().uuid();
const version = z.number().int().positive().max(2147483647);
const title = z.string().trim().min(1).max(200).refine((value) => !value.includes("\u0000"));
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => { const at = Date.parse(`${value}T00:00:00Z`); return Number.isFinite(at) && new Date(at).toISOString().startsWith(value); });
/** Optional place: trimmed, an empty box is no place. */
const place = z.string().trim().max(200).refine((value) => !value.includes("\u0000")).transform((value) => value || null).nullable().default(null);
const time = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/);
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), title, dueOn: day, dueTime: time.nullable().default(null), location: place }).strict(),
  z.object({ action: z.literal("done"), id, version, done: z.boolean() }).strict(),
  z.object({ action: z.literal("save"), id, version, title, dueOn: day, dueTime: time.nullable().default(null) }).strict(),
  z.object({ action: z.literal("delete"), id, version }).strict(),
]);
const stale = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
const columns = { id: reminders.id, title: reminders.title, dueOn: reminders.dueOn, dueTime: reminders.dueTime, location: reminders.location, doneAt: reminders.doneAt, version: reminders.version };
export type Reminder = { id: string; title: string; dueOn: string; dueTime: string | null; location: string | null; doneAt: Date | string | null; version: number };
export const reminderRange = z.object({ from: day, to: day }).refine((range) => range.from <= range.to && Date.parse(range.to) - Date.parse(range.from) <= 100 * 86_400_000);

/** The person's reminders due between two calendar days (inclusive), soonest first. Only they can read or write them (row-level security by user). */
export function listReminders(db: Database, userId: string, range: { from: string; to: string }): Promise<Reminder[]> {
  return withUser(db, userId, (tx) => tx.select(columns).from(reminders)
    .where(and(eq(reminders.userId, userId), gte(reminders.dueOn, range.from), lte(reminders.dueOn, range.to)))
    .orderBy(asc(reminders.dueOn), asc(sql`coalesce(${reminders.dueTime}, '99:99')`), asc(reminders.id)).limit(500));
}

export async function writeReminder(db: Database, userId: string, raw: unknown) {
  const input = command.parse(raw);
  if (input.action === "create") await chargeNewItem(db, userId, "reminders");
  return withUser(db, userId, async (tx) => {
    await requireAccount(tx, userId);
    if (input.action === "create") {
      await requireRoom(tx, userId, "reminders");
      return (await tx.insert(reminders).values({ userId, title: input.title, dueOn: input.dueOn, dueTime: input.dueTime, location: input.location }).returning(columns))[0];
    }
    const match = and(eq(reminders.userId, userId), eq(reminders.id, input.id), eq(reminders.version, input.version));
    if (input.action === "delete") {
      const [row] = await tx.delete(reminders).where(match).returning({ id: reminders.id });
      if (!row) throw stale();
      return row;
    }
    const changes = input.action === "save" ? { title: input.title, dueOn: input.dueOn, dueTime: input.dueTime } : { doneAt: input.done ? sql`clock_timestamp()` : null };
    const [row] = await tx.update(reminders).set({ ...changes, version: sql`${reminders.version} + 1`, updatedAt: sql`clock_timestamp()` }).where(match).returning(columns);
    if (!row) throw stale();
    return row;
  });
}

/** The person's reminder names by id, for their own Activity screen. */
export const listReminderTitles = (db: Database, userId: string) => withUser(db, userId, (tx) => tx.select({ id: reminders.id, title: reminders.title }).from(reminders)
  .where(eq(reminders.userId, userId)).orderBy(desc(reminders.updatedAt)).limit(100));
