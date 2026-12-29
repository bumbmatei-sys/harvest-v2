import "server-only";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { cache } from "react";
import { getDb } from "../db/client";
import { volunteerAssignments as assignments, volunteerSlots as slots, workspaceMembers } from "../db/schema";
import { listPersonalServing } from "./personal-serving";
import { withTenant, withUser } from "./tenancy";

/** The person's own shifts for this request (Home's next shift and, on Home, the sidebar's entry). A failed read lists nothing. */
export const servingShifts = cache(async (userId: string) => listPersonalServing(getDb(), userId).catch(() => []));

/**
 * Whether the person has a shift now or ahead anywhere, for the sidebar's entry on the other personal pages: one existence check per ministry, stopping
 * at the first. A ministry that no longer lets them in, or a failed read, counts as none.
 */
export async function hasServing(userId: string): Promise<boolean> {
  const db = getDb();
  const memberships = await withUser(db, userId, (tx) => tx.select({ tenantId: workspaceMembers.tenantId }).from(workspaceMembers).where(eq(workspaceMembers.userId, userId))).catch(() => []);
  for (const { tenantId } of memberships) {
    const found = await withTenant(db, userId, tenantId, "volunteers:read", async (tx, scope) => (await tx.select({ one: sql<number>`1` }).from(assignments)
      .innerJoin(slots, and(eq(slots.tenantId, assignments.tenantId), eq(slots.id, assignments.slotId)))
      .where(and(eq(assignments.tenantId, scope), eq(assignments.userId, userId), gt(slots.endsAt, new Date()), isNull(slots.cancelledAt))).limit(1)).length > 0).catch(() => false);
    if (found) return true;
  }
  return false;
}
