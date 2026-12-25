import "server-only";
import { and, asc, eq, gt, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { volunteerAssignments as assignments, volunteerRequests as requests, volunteerRoles as roles, volunteerSlots as slots, workspaceMembers, workspaces } from "../db/schema";
import { AccessError } from "./permissions";
import { isMinistryClosing, withTenant, withUser } from "./tenancy";

const day = z.iso.date().refine(value => !value.startsWith("0000"));
const filters = z.object({
  from: day.optional(), to: day.optional(),
  status: z.enum(["upcoming", "ongoing", "recent"]).optional(),
}).strict().refine(({ from, to }) => !from || !to || from <= to);
const limit = 100;

/** Each of the person's ministries in turn; one that no longer lets them in (membership revoked, or no roster access) contributes nothing. */
async function perMinistry<T>(db: Database, userId: string, read: (tenantId: string) => Promise<T[]>) {
  const memberships = await withUser(db, userId, tx => tx.select({ tenantId: workspaceMembers.tenantId })
    .from(workspaceMembers).where(eq(workspaceMembers.userId, userId)));
  const groups = await Promise.all(memberships.map(async ({ tenantId }) => {
    try {
      return await read(tenantId);
    } catch (error) {
      if (isMinistryClosing(error) || (error instanceof AccessError && (error.status === 403 || error.status === 404))) return [];
      throw error;
    }
  }));
  return groups.flat();
}

/** Dates are inclusive ministry service days. Without a range, include shifts ending in the last 30 days and all future shifts. */
export async function listPersonalServing(db: Database, userId: string, opts: unknown = {}) {
  const { from, to, status } = filters.parse(opts);
  const now = new Date();
  const recent = new Date(now.getTime() - 30 * 86_400_000);
  const found = await perMinistry(db, userId, (tenantId) => withTenant(db, userId, tenantId, "volunteers:read", async (tx, scope) => {
    // volunteer_change resolves member volunteers to user_id. Contact-only assignments never prove account ownership.
    const rows = await tx.select({
      id: assignments.id, slotId: slots.id, ministryId: workspaces.tenantId, ministryName: workspaces.name, timeZone: workspaces.timeZone,
      roleName: roles.name, title: slots.title, startsAt: slots.startsAt, endsAt: slots.endsAt, cancelledAt: slots.cancelledAt, cancelMessage: slots.cancelMessage,
      // A swap or a can't-serve request of theirs the ministry has not answered (one pending request of either kind is allowed).
      pending: sql<"swap" | "decline" | null>`(select ${requests.kind} from ${requests} where ${requests.tenantId} = ${assignments.tenantId} and ${requests.slotId} = ${assignments.slotId}
        and ${requests.userId} = ${userId} and ${requests.state} = 'pending' limit 1)`,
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
    return rows.map((row) => ({ ...row, status: row.startsAt > now ? "upcoming" : row.endsAt > now ? "ongoing" : "recent" }));
  }));
  return found.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()
    || a.ministryId.localeCompare(b.ministryId) || a.id.localeCompare(b.id)).slice(0, limit);
}

