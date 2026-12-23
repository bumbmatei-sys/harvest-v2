import "server-only";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Database } from "../db/client";
import { eventNotices } from "../db/schema";
import type { FeedItem } from "../lib/notification-feed";
import { listMyEvents } from "./my-events";
import { withUser } from "./tenancy";

/**
 * "This event changed" notices for the signed-in person. The rows hold ids only: each is shown with the title from the person's own events, read
 * with their current access, so one they may no longer see is left out.
 */
export async function eventFeed(db: Database, userId: string): Promise<(FeedItem & { tenantId: string })[]> {
  const rows = await withUser(db, userId, (tx) => tx.select().from(eventNotices).where(eq(eventNotices.recipientUserId, userId)).orderBy(desc(eventNotices.createdAt)).limit(50));
  if (!rows.length) return [];
  const mine = await listMyEvents(db, userId) ?? [];
  return rows.flatMap((row) => {
    const event = mine.find((item) => item.tenantId === row.tenantId && item.eventId === row.eventId);
    return event ? [{ source: "event" as const, id: row.id, kind: "event_changed", subject: event.title, actorName: null, createdAt: row.createdAt.toISOString(), unread: !row.readAt, href: "/account/events", tenantId: row.tenantId }] : [];
  });
}

export async function readEventNotices(db: Database, userId: string, ids: string[] | "all") {
  await withUser(db, userId, (tx) => tx.update(eventNotices).set({ readAt: new Date() })
    .where(and(eq(eventNotices.recipientUserId, userId), isNull(eventNotices.readAt), ids === "all" ? undefined : inArray(eventNotices.id, ids))));
}
