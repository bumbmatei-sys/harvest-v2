import "server-only";
import { and, asc, eq, gt, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { volunteerAssignments as assignments, volunteerRequests as requests, volunteerRoles as roles, volunteerSlots as slots, workspaceMembers, workspaces } from "../db/schema";
import { AccessError } from "./permissions";
import { getVolunteerRoster } from "./volunteer-roster";
import { withTenant, withUser } from "./tenancy";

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
      if (error instanceof AccessError && (error.status === 403 || error.status === 404)) return [];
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
      roleName: roles.name, title: slots.title, startsAt: slots.startsAt, endsAt: slots.endsAt,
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

const openDays = 90;
/**
 * Shifts the person can sign up to: open ones that have not started, with a free place, in ministries whose roster lets them sign up (`volunteers:participate`),
 * read through the roster's own service. Signing up and asking not to serve go through that service's commands.
 */
export async function listOpenShifts(db: Database, userId: string) {
  const now = new Date(), day = (at: number) => new Date(at).toISOString().slice(0, 10);
  const range = { from: day(now.getTime() - 86_400_000), to: day(now.getTime() + openDays * 86_400_000) };
  const found = await perMinistry(db, userId, async (tenantId) => {
    const ministry = await withTenant(db, userId, tenantId, "volunteers:participate", async (tx, scope) =>
      (await tx.select({ id: workspaces.tenantId, name: workspaces.name, timeZone: workspaces.timeZone }).from(workspaces).where(eq(workspaces.tenantId, scope)))[0]);
    const roster = await getVolunteerRoster(db, userId, tenantId, range);
    const role = new Map(roster.roles.map((item) => [item.id, item]));
    const mine = new Set(roster.assignments.filter((item) => item.userId === userId).map((item) => item.slotId));
    return roster.slots.filter((slot) => slot.open && slot.startsAt > now && slot.filled < slot.needed && !mine.has(slot.id) && !role.get(slot.roleId)?.archived)
      .map((slot) => ({ slotId: slot.id, ministryId: ministry.id, ministryName: ministry.name, timeZone: ministry.timeZone,
        roleName: role.get(slot.roleId)?.name ?? slot.title, title: slot.title, startsAt: slot.startsAt, endsAt: slot.endsAt }));
  });
  return found.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.slotId.localeCompare(b.slotId)).slice(0, limit);
}
