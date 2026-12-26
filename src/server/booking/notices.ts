import "server-only";
// The member's notices in the app: a new booking, a moved one, a cancelled one. They are the member's own rows of the mail queue (0430), sent or not.
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Database } from "../../db/client";
import { bookingMails, bookings } from "../../db/schema";
import type { FeedItem } from "../../lib/notification-feed";
import { withTenant } from "../tenancy";

const noticeKinds = ["team", "moved", "cancelled"] as const;
export function bookingNotices(db: Database, user: string, workspace: string, root: string): Promise<FeedItem[]> {
  return withTenant(db, user, workspace, "workspace:read", async (tx, tenantId) => {
    const rows = await tx.select({ id: bookingMails.id, kind: bookingMails.kind, createdAt: bookingMails.createdAt, readAt: bookingMails.readAt, bookingId: bookings.id, name: bookings.name })
      .from(bookingMails).innerJoin(bookings, eq(bookings.id, bookingMails.bookingId))
      .where(and(eq(bookingMails.tenantId, tenantId), eq(bookingMails.toWhom, "member"), eq(bookings.hostUserId, user), inArray(bookingMails.kind, [...noticeKinds])))
      .orderBy(desc(bookingMails.createdAt)).limit(20);
    return rows.map((row) => ({ source: "booking" as const, id: row.id, kind: `booking_${row.kind}`, /* Emptied by an erasure or a deleted account: the words alone then. */ subject: row.name || null, actorName: null, createdAt: row.createdAt.toISOString(), unread: !row.readAt,
      href: `${root}/bookings?booking=${row.bookingId}` }));
  });
}
export function readBookingNotices(db: Database, user: string, workspace: string, ids: string[]) {
  return withTenant(db, user, workspace, "workspace:read", (tx, tenantId) => tx.update(bookingMails).set({ readAt: new Date() })
    .where(and(eq(bookingMails.tenantId, tenantId), inArray(bookingMails.id, ids), isNull(bookingMails.readAt))));
}
