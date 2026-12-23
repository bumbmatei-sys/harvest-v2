import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { personalNotes, personalPins as pins, personalPrayers, personalReminders } from "../db/schema";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { requireAccount } from "./account-lock";
import { withUser } from "./tenancy";

const target = z.object({
  itemType: z.enum(["note", "prayer", "reminder"]),
  itemId: z.string().uuid(),
}).strict();

export function listPersonalPins(db: Database, userId: string) {
  return withUser(db, userId, (tx) => tx.select({
    id: pins.id, itemType: pins.itemType, itemId: pins.itemId, createdAt: pins.createdAt,
    title: sql<string>`coalesce(${personalNotes.title}, ${personalPrayers.title}, ${personalReminders.title}, '')`,
    text: sql<string>`coalesce(left(${personalNotes.body}, 600), left(${personalPrayers.body}, 600), '')`,
    /** A reminder's day, so a link to it can open that day. */
    dueOn: personalReminders.dueOn,
  }).from(pins)
    .leftJoin(personalNotes, and(eq(personalNotes.userId, userId), eq(personalNotes.id, pins.noteId)))
    .leftJoin(personalPrayers, and(eq(personalPrayers.userId, userId), eq(personalPrayers.id, pins.prayerId)))
    .leftJoin(personalReminders, and(eq(personalReminders.userId, userId), eq(personalReminders.id, pins.reminderId)))
    .where(eq(pins.userId, userId)).orderBy(desc(pins.createdAt), asc(pins.id)).limit(500));
}

export function addPersonalPin(db: Database, userId: string, raw: unknown) {
  const input = target.parse(raw);
  return withUser(db, userId, async (tx) => {
    await requireAccount(tx, userId);
    const source = { note: personalNotes, prayer: personalPrayers, reminder: personalReminders }[input.itemType];
    const [item] = await tx.select({ id: source.id }).from(source)
      .where(and(eq(source.userId, userId), eq(source.id, input.itemId))).for("key share");
    if (!item) throw new AccessError(404, message("Errors.linkTargetNotFound"));
    await tx.insert(pins).values({ userId, ...input })
      .onConflictDoNothing({ target: [pins.userId, pins.itemType, pins.itemId] });
    return { ...input, pinned: true };
  });
}

export function removePersonalPin(db: Database, userId: string, raw: unknown) {
  const input = target.parse(raw);
  return withUser(db, userId, async (tx) => {
    await tx.delete(pins).where(and(eq(pins.userId, userId), eq(pins.itemType, input.itemType), eq(pins.itemId, input.itemId)));
    return { ...input, pinned: false };
  });
}
