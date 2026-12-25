import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { volunteerAssignments, volunteerRoles, volunteerSlots, workspaces } from "../db/schema";
import { fromLocalInput, toLocalInput } from "../lib/event-view";
import { audit, changedFields } from "./audit";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

const dayMs = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / dayMs);
const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * dayMs).toISOString().slice(0, 10);

/** How many of these dates have someone assigned to serve. Zero for someone who may not manage serving: they are not told. */
export async function datesWithServing(db: Database, user: string, tenantId: string, ids: string[]) {
  if (!ids.length) return 0;
  return asServingManager(db, user, tenantId, 0, async (tx, tenant) => {
    const rows = await tx.selectDistinct({ eventId: volunteerSlots.eventId }).from(volunteerSlots)
      .innerJoin(volunteerAssignments, and(eq(volunteerAssignments.tenantId, volunteerSlots.tenantId), eq(volunteerAssignments.slotId, volunteerSlots.id)))
      .where(and(eq(volunteerSlots.tenantId, tenant), inArray(volunteerSlots.eventId, ids)));
    return rows.length;
  });
}

async function asServingManager<T>(db: Database, user: string, tenantId: string, otherwise: T, run: (tx: Transaction, tenant: string) => Promise<T>) {
  try {
    return await withTenant(db, user, tenantId, "volunteers:manage", run);
  } catch (error) {
    if (error instanceof AccessError && (error.status === 403 || error.status === 404)) return otherwise;
    throw error;
  }
}

/**
 * Gives new dates of a repeating event the serving times of the nearest earlier date that has them: same team, title, places and wall clock time, nobody
 * assigned. Only someone who may manage serving does this; for anyone else the dates are made without serving times. A repeat adds nothing twice.
 */
export async function copyServingTimes(db: Database, user: string, tenantId: string, created: string[]) {
  if (!created.length) return;
  await asServingManager(db, user, tenantId, undefined, async (tx, tenant) => {
    const [workspace] = await tx.select({ zone: workspaces.timeZone }).from(workspaces).where(eq(workspaces.tenantId, tenant));
    const serviceDay = new Intl.DateTimeFormat("fr-CA", { dateStyle: "short", timeZone: workspace.zone });
    // Each event's dates, in order, as the series definer lists them.
    const info = async (id: string) => (await tx.execute<{ dates: { id: string; startsAt: string; timeZone: string }[] | null }>(sql`
      select public.events_series_operate(${tenant}::uuid, ${id}::uuid, 'info', '{}'::jsonb)->'data'->'dates' as dates`)).rows[0].dates ?? [];
    const fresh = new Set(created);
    let dates = await info(created[0]);
    for (const id of created) {
      if (!dates.some((date) => date.id === id)) dates = await info(id);
      const at = dates.findIndex((date) => date.id === id);
      if (at < 0) continue;
      const date = dates[at];
      let from: (typeof dates)[number] | undefined, source: { slot: typeof volunteerSlots.$inferSelect }[] = [];
      for (let back = at - 1; back >= 0 && !source.length; back--) {
        if (fresh.has(dates[back].id)) continue;
        from = dates[back];
        source = await tx.select({ slot: volunteerSlots }).from(volunteerSlots)
          .innerJoin(volunteerRoles, and(eq(volunteerRoles.tenantId, volunteerSlots.tenantId), eq(volunteerRoles.id, volunteerSlots.roleId), eq(volunteerRoles.archived, false)))
          .where(and(eq(volunteerSlots.tenantId, tenant), eq(volunteerSlots.eventId, from.id), isNull(volunteerSlots.cancelledAt))).orderBy(asc(volunteerSlots.startsAt), asc(volunteerSlots.id));
      }
      if (!from || !source.length) continue;
      const shift = daysBetween(toLocalInput(from.startsAt, from.timeZone).slice(0, 10), toLocalInput(date.startsAt, date.timeZone).slice(0, 10));
      const present = await tx.select().from(volunteerSlots).where(and(eq(volunteerSlots.tenantId, tenant), eq(volunteerSlots.eventId, id)));
      for (const { slot } of source) {
        const move = (instant: Date) => {
          const local = toLocalInput(instant.toISOString(), date.timeZone);
          return new Date(fromLocalInput(`${addDays(local.slice(0, 10), shift)}T${local.slice(11)}`, date.timeZone)!);
        };
        const startsAt = move(slot.startsAt), end = move(slot.endsAt);
        const endsAt = end > startsAt ? end : new Date(startsAt.getTime() + (slot.endsAt.getTime() - slot.startsAt.getTime()));
        if (present.some((other) => other.roleId === slot.roleId && other.title === slot.title && other.startsAt.getTime() === startsAt.getTime())) continue;
        const data = { roleId: slot.roleId, eventId: id, title: slot.title, needed: slot.needed, open: slot.open, startsAt, endsAt, serviceDate: serviceDay.format(startsAt) };
        const [saved] = await tx.insert(volunteerSlots).values({ tenantId: tenant, ...data }).returning({ id: volunteerSlots.id });
        await audit(tx, tenant, user, "volunteers.slot", saved.id, { fields: changedFields(data) });
      }
    }
  });
}
