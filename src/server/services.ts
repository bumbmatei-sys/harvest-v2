import "server-only";

import { and, asc, count, desc, eq, gte, inArray, lt, or, sql, sum } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, serviceOrders, serviceParts, services, volunteerRoles } from "../db/schema";
import { message } from "../i18n/messages";
import { newOrderInput, newServiceInput, partInput, serviceInput, type ServicePart } from "../lib/service-order";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

const uuid = z.uuid();
const missing = () => new AccessError(404, message("Errors.fileNotFound"));
const conflict = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
/** Planning is for whoever manages volunteers: the permission, then the database's own owner-or-admin row rule. */
const planning = <T>(db: Database, user: string, tenant: string, run: (tx: Transaction, tenantId: string) => Promise<T>) =>
  withTenant(db, user, uuid.parse(tenant), "volunteers:manage", async (tx, tenantId, role) => {
    // A collaborator's volunteer grant does not reach these tables, so it does not open the page either.
    if (role !== "owner" && role !== "admin") throw new AccessError(403, message("Errors.workspaceAccessDenied"));
    return run(tx, tenantId);
  });

const columns = { id: services.id, title: services.title, startsAt: services.startsAt, arriveMinutes: services.arriveMinutes, version: services.version, sharedAt: services.sharedAt };
/** A service stays "coming" until a day after it starts. */
const since = (now: Date) => new Date(now.getTime() - 24 * 3_600_000);

export function listServices(db: Database, user: string, tenant: string, now = new Date()) {
  return planning(db, user, tenant, async (tx, tenantId) => {
    const coming = await tx.select(columns).from(services).where(and(eq(services.tenantId, tenantId), gte(services.startsAt, since(now)))).orderBy(asc(services.startsAt), asc(services.id)).limit(50);
    const past = await tx.select(columns).from(services).where(and(eq(services.tenantId, tenantId), lt(services.startsAt, since(now)))).orderBy(desc(services.startsAt), desc(services.id)).limit(10);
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
  const [service] = await tx.select(columns).from(services).where(and(eq(services.tenantId, tenantId), eq(services.id, id)));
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
    return { service: record, roles };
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

/** Saves the whole order at once, from the version the person was looking at. */
export function saveService(db: Database, user: string, tenant: string, id: string, raw: unknown) {
  return planning(db, user, tenant, async (tx, tenantId) => {
    const input = serviceInput.parse(raw), serviceId = uuid.parse(id);
    const [current] = await tx.select({ version: services.version }).from(services).where(and(eq(services.tenantId, tenantId), eq(services.id, serviceId))).for("update");
    if (!current) throw missing();
    if (current.version !== input.version) throw conflict();
    await checkRoles(tx, tenantId, input.parts);
    await tx.update(services).set({ title: input.title, startsAt: new Date(input.startsAt), arriveMinutes: input.arriveMinutes, version: input.version + 1, updatedAt: new Date() })
      .where(and(eq(services.tenantId, tenantId), eq(services.id, serviceId)));
    await tx.delete(serviceParts).where(and(eq(serviceParts.tenantId, tenantId), eq(serviceParts.serviceId, serviceId)));
    await writeParts(tx, tenantId, serviceId, input.parts);
    return { version: input.version + 1 };
  });
}

export function deleteService(db: Database, user: string, tenant: string, id: string) {
  const serviceId = uuid.parse(id);
  return planning(db, user, tenant, async (tx, tenantId) => {
    const gone = await tx.delete(services).where(and(eq(services.tenantId, tenantId), eq(services.id, serviceId))).returning({ id: services.id });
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
