import "server-only";
// The owner's notices about the Free plan's public ways in (0419): at the start of the extra 30 days, seven days before their end and at the end.
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { ministryIntakeNotices } from "../db/schema";
import type { FeedItem } from "../lib/notification-feed";
import { planEnforcementEnabled } from "./plans";
import { withTenant } from "./tenancy";

/** Only the person a notice was written for reads it (row security), and only owners are written to. */
export function intakeNotices(db: Database, user: string, workspace: string, root: string): Promise<FeedItem[]> {
  return withTenant(db, user, workspace, "workspace:read", async (tx, tenantId) => {
    // The end and the seven-day notice are written when time has passed; the owner's own read brings them up to date.
    if (planEnforcementEnabled()) await tx.execute(sql`select public.ministry_intake_tick()`);
    const rows = await tx.select().from(ministryIntakeNotices)
      .where(and(eq(ministryIntakeNotices.tenantId, tenantId), eq(ministryIntakeNotices.recipientUserId, user)))
      .orderBy(desc(ministryIntakeNotices.createdAt)).limit(20);
    return rows.map((row) => ({ source: "plan" as const, id: row.id, kind: `intake_${row.kind}`, subject: row.endsAt.toISOString().slice(0, 10), actorName: null,
      createdAt: row.createdAt.toISOString(), unread: !row.readAt, href: `${root}/settings?section=plan` }));
  });
}

export function readIntakeNotices(db: Database, user: string, workspace: string, ids: string[]) {
  return withTenant(db, user, workspace, "workspace:read", (tx, tenantId) => tx.update(ministryIntakeNotices).set({ readAt: new Date() })
    .where(and(eq(ministryIntakeNotices.tenantId, tenantId), eq(ministryIntakeNotices.recipientUserId, user), inArray(ministryIntakeNotices.id, ids), isNull(ministryIntakeNotices.readAt))));
}
