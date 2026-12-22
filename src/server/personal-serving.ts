import "server-only";
import { and, asc, eq, gt, gte, lte } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { volunteerAssignments as assignments, volunteerRoles as roles, volunteerSlots as slots, workspaceMembers, workspaces } from "../db/schema";
import { AccessError } from "./permissions";
import { withTenant, withUser } from "./tenancy";

const day = z.iso.date().refine(value => !value.startsWith("0000"));
const filters = z.object({
  from: day.optional(), to: day.optional(),
  status: z.enum(["upcoming", "ongoing", "recent"]).optional(),
}).strict().refine(({ from, to }) => !from || !to || from <= to);
const limit = 100;

/** Dates are inclusive ministry service days. Without a range, include shifts ending in the last 30 days and all future shifts. */
export async function listPersonalServing(db: Database, userId: string, opts: unknown = {}) {
  const { from, to, status } = filters.parse(opts);
  const memberships = await withUser(db, userId, tx => tx.select({ tenantId: workspaceMembers.tenantId })
    .from(workspaceMembers).where(eq(workspaceMembers.userId, userId)));
  const now = new Date();
  const recent = new Date(now.getTime() - 30 * 86_400_000);
  const groups = await Promise.all(memberships.map(async ({ tenantId }) => {
    try {
      return await withTenant(db, userId, tenantId, "volunteers:read", async (tx, scope) => {
        // volunteer_change resolves member volunteers to user_id. Contact-only assignments never prove account ownership.
        const rows = await tx.select({
          id: assignments.id, ministryId: workspaces.tenantId, ministryName: workspaces.name, timeZone: workspaces.timeZone,
          roleName: roles.name, title: slots.title, startsAt: slots.startsAt, endsAt: slots.endsAt, eventId: slots.eventId,
        }).from(assignments)
          .innerJoin(workspaces, eq(workspaces.tenantId, assignments.tenantId))
          .innerJoin(slots, and(eq(slots.tenantId, assignments.tenantId), eq(slots.id, assignments.slotId)))
          .innerJoin(roles, and(eq(roles.tenantId, assignments.tenantId), eq(roles.id, assignments.roleId)))
          .where(and(eq(assignments.tenantId, scope), eq(assignments.userId, userId),
            from ? gte(slots.serviceDate, from) : undefined, to ? lte(slots.serviceDate, to) : undefined,
            !from && !to ? gte(slots.endsAt, recent) : undefined,
            status === "upcoming" ? gt(slots.startsAt, now) : undefined,
            status === "ongoing" ? and(lte(slots.startsAt, now), gt(slots.endsAt, now)) : undefined,
            status === "recent" ? lte(slots.endsAt, now) : undefined,
          )).orderBy(asc(slots.startsAt), asc(assignments.id)).limit(limit);
        return rows.map(({ eventId, ...row }) => ({
          ...row,
          status: row.startsAt > now ? "upcoming" : row.endsAt > now ? "ongoing" : "recent",
          linkPath: eventId ? `/workspaces/${scope}/events/${eventId}` : null,
        }));
      });
    } catch (error) {
      // Membership may have been revoked or may not grant roster access.
      if (error instanceof AccessError && error.status === 403) return [];
      throw error;
    }
  }));
  return groups.flat().sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()
    || a.ministryId.localeCompare(b.ministryId) || a.id.localeCompare(b.id)).slice(0, limit);
}
