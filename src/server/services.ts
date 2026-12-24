import "server-only";

import { and, asc, count, desc, eq, gte, inArray, isNull, lt, or, sql, sum } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, serviceOrders, serviceParts, services, volunteerAssignments, volunteerRoles, volunteerSlots, workspaceMembers, workspaces } from "../db/schema";
import { message } from "../i18n/messages";
import { newOrderInput, newServiceInput, partInput, serviceInput, type ServicePart } from "../lib/service-order";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

const uuid = z.uuid();
const missing = () => new AccessError(404, message("Errors.fileNotFound"));
const conflict = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
/** Planning is for whoever manages volunteers, a collaborator with that grant included; the database's own row rule (volunteer_role) asks the same. */
const planning = <T>(db: Database, user: string, tenant: string, run: (tx: Transaction, tenantId: string) => Promise<T>) =>
  withTenant(db, user, uuid.parse(tenant), "volunteers:manage", (tx, tenantId) => run(tx, tenantId));

const columns = { id: services.id, title: services.title, startsAt: services.startsAt, arriveMinutes: services.arriveMinutes, version: services.version, sharedAt: services.sharedAt, sharedVersion: services.sharedVersion };
/** A service stays "coming" until a day after it starts. */
const since = (now: Date) => new Date(now.getTime() - 24 * 3_600_000);

export function listServices(db: Database, user: string, tenant: string, now = new Date()) {
  return planning(db, user, tenant, async (tx, tenantId) => {
    const coming = await tx.select(columns).from(services).where(and(eq(services.tenantId, tenantId), isNull(services.archivedAt), gte(services.startsAt, since(now)))).orderBy(asc(services.startsAt), asc(services.id)).limit(50);
    const past = await tx.select(columns).from(services).where(and(eq(services.tenantId, tenantId), isNull(services.archivedAt), lt(services.startsAt, since(now)))).orderBy(desc(services.startsAt), desc(services.id)).limit(10);
    const ids = [...coming, ...past].map((item) => item.id);
    const totals = ids.length ? await tx.select({ serviceId: serviceParts.serviceId, parts: count(), minutes: sum(serviceParts.minutes) }).from(serviceParts)
      .where(and(eq(serviceParts.tenantId, tenantId), inArray(serviceParts.serviceId, ids))).groupBy(serviceParts.serviceId) : [];
    const summary = (item: (typeof coming)[number]) => {
      const total = totals.find((row) => row.serviceId === item.id);
      return { ...item, startsAt: item.startsAt.toISOString(), sharedAt: item.sharedAt?.toISOString() ?? null, parts: total?.parts ?? 0, minutes: Number(total?.minutes ?? 0) };
    };
    const orders = await tx.select({ id: serviceOrders.id, name: serviceOrders.name, parts: serviceOrders.parts }).from(serviceOrders)
      .where(eq(serviceOrders.tenantId, tenantId)).orderBy(asc(serviceOrders.name), asc(serviceOrders.id)).limit(50);
    return { coming: coming.map(summary), past: past.map(summary), orders: orders.map((order) => {
      const parts = order.parts as ServicePart[];
      return { id: order.id, name: order.name, parts: parts.length, minutes: parts.reduce((total, part) => total + part.minutes, 0) };
    }) };
  });
}
export type ServiceList = Awaited<ReturnType<typeof listServices>>;

async function read(tx: Transaction, tenantId: string, id: string) {
  const [service] = await tx.select(columns).from(services).where(and(eq(services.tenantId, tenantId), eq(services.id, id), isNull(services.archivedAt)));
  if (!service) throw missing();
  const parts = await tx.select({ kind: serviceParts.kind, title: serviceParts.title, minutes: serviceParts.minutes, who: serviceParts.who, roleId: serviceParts.roleId,
    songKey: serviceParts.songKey, note: serviceParts.note, noteShared: serviceParts.noteShared }).from(serviceParts)
    .where(and(eq(serviceParts.tenantId, tenantId), eq(serviceParts.serviceId, id))).orderBy(asc(serviceParts.position));
  return { ...service, startsAt: service.startsAt.toISOString(), sharedAt: service.sharedAt?.toISOString() ?? null, parts };
}
export type ServiceRecord = Awaited<ReturnType<typeof read>>;

export function getService(db: Database, user: string, tenant: string, id: string) {
  return planning(db, user, tenant, async (tx, tenantId) => {
    const record = await read(tx, tenantId, uuid.parse(id));
    // Teams that can be chosen, and any a part already has even though it was archived since, so its name still shows.
    const used = record.parts.map((part) => part.roleId).filter((role): role is string => role !== null);
    const roles = await tx.select({ id: volunteerRoles.id, name: volunteerRoles.name, archived: volunteerRoles.archived }).from(volunteerRoles)
      .where(and(eq(volunteerRoles.tenantId, tenantId), sql`${volunteerRoles.campaignId} is null`, used.length ? or(eq(volunteerRoles.archived, false), inArray(volunteerRoles.id, used)) : eq(volunteerRoles.archived, false))).orderBy(asc(volunteerRoles.name));
    // Which of the accounts on the team are members here: they get a notice on sharing, others see it under Serving.
    const members = (await tx.selectDistinct({ userId: workspaceMembers.userId }).from(volunteerAssignments)
      .innerJoin(volunteerSlots, and(eq(volunteerSlots.tenantId, volunteerAssignments.tenantId), eq(volunteerSlots.id, volunteerAssignments.slotId)))
      .innerJoin(workspaceMembers, and(eq(workspaceMembers.tenantId, volunteerAssignments.tenantId), eq(workspaceMembers.userId, volunteerAssignments.userId)))
      .where(and(eq(volunteerSlots.tenantId, tenantId), eq(volunteerSlots.serviceId, record.id)))).map((row) => row.userId);
    const [workspace] = await tx.select({ zone: workspaces.timeZone }).from(workspaces).where(eq(workspaces.tenantId, tenantId));
    // The service's date where the ministry is: who is on a team that day can be asked.
    const day = new Intl.DateTimeFormat("fr-CA", { dateStyle: "short", timeZone: workspace!.zone }).format(new Date(record.startsAt));
    return { service: record, roles, members, day };
  });
}

/** A team role must be this ministry's. */
async function checkRoles(tx: Transaction, tenantId: string, parts: readonly ServicePart[]) {
  const wanted = [...new Set(parts.map((part) => part.roleId).filter((id): id is string => id !== null))];
  if (!wanted.length) return;
  const found = await tx.select({ id: volunteerRoles.id }).from(volunteerRoles).where(and(eq(volunteerRoles.tenantId, tenantId), inArray(volunteerRoles.id, wanted)));
  if (found.length !== wanted.length) throw missing();
}
const writeParts = (tx: Transaction, tenantId: string, serviceId: string, parts: readonly ServicePart[]) => parts.length
  ? tx.insert(serviceParts).values(parts.map((part, position) => ({ ...part, tenantId, serviceId, position }))) : Promise.resolve();

export function createService(db: Database, user: string, tenant: string, raw: unknown) {
  return planning(db, user, tenant, async (tx, tenantId) => {
    const input = newServiceInput.parse(raw);
    let parts: ServicePart[] = [];
    if (input.from && "orderId" in input.from) {
      const [order] = await tx.select({ parts: serviceOrders.parts }).from(serviceOrders).where(and(eq(serviceOrders.tenantId, tenantId), eq(serviceOrders.id, input.from.orderId)));
      if (!order) throw missing();
      parts = z.array(partInput).parse(order.parts);
    } else if (input.from) parts = (await read(tx, tenantId, input.from.serviceId)).parts;
    // A role archived or removed since the order was saved is left off, not refused.
    const roles = new Set((await tx.select({ id: volunteerRoles.id }).from(volunteerRoles).where(eq(volunteerRoles.tenantId, tenantId))).map((role) => role.id));
    parts = parts.map((part) => part.roleId && !roles.has(part.roleId) ? { ...part, roleId: null } : part);
    const [made] = await tx.insert(services).values({ tenantId, title: input.title, startsAt: new Date(input.startsAt), createdBy: user }).returning({ id: services.id });
    await writeParts(tx, tenantId, made!.id, parts);
    await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "service.create", targetId: made!.id });
    return { id: made!.id };
  });
}

/** A team is asked for from arrival until the service ends. */
export function teamTimes(startsAt: Date, arriveMinutes: number | null, minutes: number) {
  return { startsAt: new Date(startsAt.getTime() - (arriveMinutes ?? 0) * 60_000), endsAt: new Date(startsAt.getTime() + Math.max(minutes, 15) * 60_000) };
}

/** A service's shifts follow its name and time in the same transaction, and the people on them are told. */
async function moveTeam(tx: Transaction, tenantId: string, serviceId: string, service: { title: string; startsAt: Date; arriveMinutes: number | null }, minutes: number, announce = true) {
  const slots = await tx.select().from(volunteerSlots).where(and(eq(volunteerSlots.tenantId, tenantId), eq(volunteerSlots.serviceId, serviceId)));
  if (!slots.length) return;
  const times = teamTimes(service.startsAt, service.arriveMinutes, minutes);
  const [workspace] = await tx.select({ zone: workspaces.timeZone }).from(workspaces).where(eq(workspaces.tenantId, tenantId));
  const serviceDate = new Intl.DateTimeFormat("fr-CA", { dateStyle: "short", timeZone: workspace!.zone }).format(times.startsAt);
  for (const slot of slots) {
    // A later end alone (a longer order) is nothing anyone needs to hear about.
    const moved = slot.startsAt.getTime() !== times.startsAt.getTime() || slot.title !== service.title;
    if (!moved && slot.endsAt.getTime() === times.endsAt.getTime()) continue;
    await tx.update(volunteerSlots).set({ title: service.title, ...times, serviceDate }).where(and(eq(volunteerSlots.tenantId, tenantId), eq(volunteerSlots.id, slot.id)));
    if (moved && announce) await tx.execute(sql`select public.volunteer_change(${tenantId}::uuid, 'announce', ${slot.id}::uuid, null, null, null)`);
  }
}

/** Saves the whole order at once, from the version the person was looking at. */
export function saveService(db: Database, user: string, tenant: string, id: string, raw: unknown) {
  return planning(db, user, tenant, async (tx, tenantId) => {
    const input = serviceInput.parse(raw), serviceId = uuid.parse(id);
    // The same lock as the roster's own changes, taken first so the two can't wait on each other.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('volunteer:' || ${tenantId}, 0))`);
    const [current] = await tx.select({ version: services.version, sharedAt: services.sharedAt }).from(services).where(and(eq(services.tenantId, tenantId), eq(services.id, serviceId), isNull(services.archivedAt))).for("update");
    if (!current) throw missing();
    if (current.version !== input.version) throw conflict();
    await checkRoles(tx, tenantId, input.parts);
    await tx.update(services).set({ title: input.title, startsAt: new Date(input.startsAt), arriveMinutes: input.arriveMinutes, version: input.version + 1, updatedAt: new Date() })
      .where(and(eq(services.tenantId, tenantId), eq(services.id, serviceId)));
    await tx.delete(serviceParts).where(and(eq(serviceParts.tenantId, tenantId), eq(serviceParts.serviceId, serviceId)));
    await writeParts(tx, tenantId, serviceId, input.parts);
    // Before the first Share the people asked need the right name and time at once; afterwards a change is a draft until "Share changes".
    if (!current.sharedAt) await moveTeam(tx, tenantId, serviceId, { title: input.title, startsAt: new Date(input.startsAt), arriveMinutes: input.arriveMinutes }, input.parts.reduce((total, part) => total + part.minutes, 0));
    return { version: input.version + 1 };
  });
}

/** Takes a service off the page. With people on its team it is refused: take them off first, so nobody keeps a shift for a service that is gone. */
export function deleteService(db: Database, user: string, tenant: string, id: string) {
  const serviceId = uuid.parse(id);
  return planning(db, user, tenant, async (tx, tenantId) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('volunteer:' || ${tenantId}, 0))`);
    const [asked] = await tx.select({ id: volunteerAssignments.id }).from(volunteerAssignments)
      .innerJoin(volunteerSlots, and(eq(volunteerSlots.tenantId, volunteerAssignments.tenantId), eq(volunteerSlots.id, volunteerAssignments.slotId)))
      .where(and(eq(volunteerSlots.tenantId, tenantId), eq(volunteerSlots.serviceId, serviceId))).limit(1);
    if (asked) throw new AccessError(409, message("Errors.takeTheTeamOffThisServiceFirst"));
    const gone = await tx.update(services).set({ archivedAt: new Date() }).where(and(eq(services.tenantId, tenantId), eq(services.id, serviceId), isNull(services.archivedAt))).returning({ id: services.id });
    if (!gone.length) throw missing();
    await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "service.delete", targetId: serviceId });
    return { ok: true as const };
  });
}

export function saveServiceOrder(db: Database, user: string, tenant: string, raw: unknown) {
  return planning(db, user, tenant, async (tx, tenantId) => {
    const input = newOrderInput.parse(raw);
    const { parts } = await read(tx, tenantId, input.serviceId);
    const [made] = await tx.insert(serviceOrders).values({ tenantId, name: input.name, parts, createdBy: user }).returning({ id: serviceOrders.id });
    return { id: made!.id };
  });
}

export function deleteServiceOrder(db: Database, user: string, tenant: string, id: string) {
  const orderId = uuid.parse(id);
  return planning(db, user, tenant, async (tx, tenantId) => {
    const gone = await tx.delete(serviceOrders).where(and(eq(serviceOrders.tenantId, tenantId), eq(serviceOrders.id, orderId))).returning({ id: serviceOrders.id });
    if (!gone.length) throw missing();
    return { ok: true as const };
  });
}

export type ShareResult = { notified: number; others: string[] };
/** Share with the team: what is stored at this version becomes what the team sees. The database checks who may, and tells them. */
export function shareService(db: Database, user: string, tenant: string, id: string, raw: unknown) {
  const serviceId = uuid.parse(id);
  return planning(db, user, tenant, async (tx, tenantId) => {
    const { version } = z.strictObject({ version: z.number().int().min(1) }).parse(raw);
    const { rows: [row] } = await tx.execute<{ result: ShareResult & { outcome: string } }>(sql`select public.service_share(${tenantId}::uuid, ${serviceId}::uuid, ${version}::integer) as result`);
    if (row!.result.outcome === "conflict") throw conflict();
    if (row!.result.outcome !== "ok") throw missing();
    // The shifts follow what was just shared; the share's own notice is the one that tells.
    const shared = await read(tx, tenantId, serviceId);
    await moveTeam(tx, tenantId, serviceId, { title: shared.title, startsAt: new Date(shared.startsAt), arriveMinutes: shared.arriveMinutes }, shared.parts.reduce((total, part) => total + part.minutes, 0), false);
    return { notified: row!.result.notified, others: row!.result.others };
  });
}
