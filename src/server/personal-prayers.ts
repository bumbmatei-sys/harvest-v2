import "server-only";
import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { personalPrayers as prayers } from "../db/schema";
import { message } from "../i18n/messages";
import { requireAccount } from "./account-lock";
import { chargeNewItem, requireRoom } from "./personal-limits";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

const id = z.string().uuid();
const version = z.number().int().positive().max(2147483647);
const noNul = (value: string) => !value.includes("\u0000");
const title = z.string().trim().min(1).max(200).refine(noNul);
const body = z.string().trim().max(5000).refine(noNul);
/** The person's own calendar day. The server accepts only today in some time zone (UTC-12 to UTC+14), so "I prayed today" cannot be set for another day. */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const at = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(at) && at >= Date.parse(new Date(Date.now() - 12 * 3_600_000).toISOString().slice(0, 10) + "T00:00:00Z") && at <= Date.parse(new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10) + "T00:00:00Z");
});
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), title, body: body.default("") }).strict(),
  z.object({ action: z.literal("save"), id, version, title, body }).strict(),
  z.object({ action: z.literal("prayed"), id, version, day: day.nullable() }).strict(),
  z.object({ action: z.literal("answered"), id, version, answered: z.boolean() }).strict(),
  z.object({ action: z.literal("delete"), id, version }).strict(),
]);
const stale = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
const touch = { version: sql`${prayers.version} + 1`, updatedAt: sql`clock_timestamp()` };
const columns = { id: prayers.id, title: prayers.title, body: prayers.body, answeredAt: prayers.answeredAt, lastPrayedOn: prayers.lastPrayedOn, version: prayers.version, createdAt: prayers.createdAt };
export type Prayer = { id: string; title: string; body: string; answeredAt: Date | string | null; lastPrayedOn: string | null; version: number; createdAt: Date | string };

/** The person's prayers, newest first. Only they can read or write them (row-level security by user). */
export function listPrayers(db: Database, userId: string): Promise<Prayer[]> {
  return withUser(db, userId, (tx) => tx.select(columns).from(prayers).where(eq(prayers.userId, userId)).orderBy(desc(prayers.createdAt), desc(prayers.id)).limit(500));
}

/** The prayers the person last prayed on a day in a range (their own calendar days, inclusive), for the calendar. */
export function listPrayedBetween(db: Database, userId: string, range: { from: string; to: string }): Promise<{ id: string; title: string; day: string }[]> {
  return withUser(db, userId, async (tx) => (await tx.select({ id: prayers.id, title: prayers.title, day: prayers.lastPrayedOn }).from(prayers)
    .where(and(eq(prayers.userId, userId), gte(prayers.lastPrayedOn, range.from), lte(prayers.lastPrayedOn, range.to)))
    .orderBy(asc(prayers.lastPrayedOn), asc(prayers.id)).limit(500)).flatMap((row) => row.day ? [{ id: row.id, title: row.title, day: row.day }] : []));
}

export async function writePrayer(db: Database, userId: string, raw: unknown) {
  const input = command.parse(raw);
  if (input.action === "create") await chargeNewItem(db, userId, "prayers");
  return withUser(db, userId, async (tx) => {
    await requireAccount(tx, userId);
    if (input.action === "create") {
      await requireRoom(tx, userId, "prayers");
      return (await tx.insert(prayers).values({ userId, title: input.title, body: input.body }).returning(columns))[0];
    }
    const match = and(eq(prayers.userId, userId), eq(prayers.id, input.id), eq(prayers.version, input.version));
    if (input.action === "delete") {
      const [row] = await tx.delete(prayers).where(match).returning({ id: prayers.id });
      if (!row) throw stale();
      return row;
    }
    const set = input.action === "save" ? { title: input.title, body: input.body }
      : input.action === "prayed" ? { lastPrayedOn: input.day }
      : { answeredAt: input.answered ? sql`clock_timestamp()` : null };
    const [row] = await tx.update(prayers).set({ ...set, ...touch }).where(match).returning(columns);
    if (!row) throw stale();
    return row;
  });
}
