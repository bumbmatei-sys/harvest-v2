import "server-only";

import { and, asc, count, desc, eq, gte, inArray, isNull, lt, or, sql, sum, ne } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, files, serviceOrders, serviceParts, services, volunteerAssignments, volunteerRoles, volunteerSlots, workspaceMembers, workspaces } from "../db/schema";
import { message } from "../i18n/messages";
import { newOrderInput, newServiceInput, partInput, serviceInput, type ServicePart } from "../lib/service-order";
import { eventsEnabled, getEvent, listComingEvents } from "./events";
import { mayReadAll } from "./files/read-right";
import { once } from "./once";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

const uuid = z.uuid();
const missing = () => new AccessError(404, message("Errors.fileNotFound"));
const conflict = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
/** Planning is for whoever manages volunteers, a collaborator with that grant included; the database's own row rule (volunteer_role) asks the same. */
const planning = <T>(db: Database, user: string, tenant: string, run: (tx: Transaction, tenantId: string, access: string) => Promise<T>) =>
  withTenant(db, user, uuid.parse(tenant), "volunteers:manage", (tx, tenantId, _role, access) => run(tx, tenantId, access));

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
    songKey: serviceParts.songKey, note: serviceParts.note, noteShared: serviceParts.noteShared, fileId: serviceParts.fileId }).from(serviceParts)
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
    const attached = record.parts.map((part) => part.fileId).filter((file): file is string => file !== null);
    const named = attached.length ? await tx.select({ id: files.id, name: files.name, status: files.status }).from(files).where(and(eq(files.tenantId, tenantId), inArray(files.id, attached))) : [];
    return { service: record, roles, members, day, files: named.map(({ id, name, status }) => status === "deleted" ? { id, name: "", deleted: true } : { id, name }) };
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

export function createService(db: Database, user: string, tenant: string, raw: unknown, key?: unknown) {
  return planning(db, user, tenant, async (tx, tenantId) => {
    const input = newServiceInput.parse(raw);
    const stands = async (made: string) => (await tx.select({ id: services.id }).from(services).where(and(eq(services.tenantId, tenantId), eq(services.id, made), isNull(services.archivedAt)))).length > 0;
    return once(tx, { tenantId, userId: user, kind: "services.service", key, input }, async () => {
      let parts: ServicePart[] = [];
      if (input.from && "orderId" in input.from) {
        const [order] = await tx.select({ parts: serviceOrders.parts }).from(serviceOrders).where(and(eq(serviceOrders.tenantId, tenantId), eq(serviceOrders.id, input.from.orderId)));
        if (!order) throw missing();
        parts = z.array(partInput).parse(order.parts);
      } else if (input.from) parts = (await read(tx, tenantId, input.from.serviceId)).parts;
      // A role archived or removed since the order was saved is left off, not refused.
      const roles = new Set((await tx.select({ id: volunteerRoles.id }).from(volunteerRoles).where(eq(volunteerRoles.tenantId, tenantId))).map((role) => role.id));
      parts = parts.map((part) => part.roleId && !roles.has(part.roleId) ? { ...part, roleId: null } : part);
      // The same for a file that has left Files since.
      const kept = parts.map((part) => part.fileId).filter((file): file is string => file !== null);
      const there = new Set(kept.length ? (await tx.select({ id: files.id }).from(files).where(and(eq(files.tenantId, tenantId), inArray(files.id, kept), ne(files.status, "deleted")))).map((file) => file.id) : []);
      parts = parts.map((part) => part.fileId && !there.has(part.fileId) ? { ...part, fileId: null } : part);
      const [made] = await tx.insert(services).values({ tenantId, title: input.title, startsAt: new Date(input.startsAt), createdBy: user }).returning({ id: services.id });
      await writeParts(tx, tenantId, made!.id, parts);
      await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "service.create", targetId: made!.id });
      return { id: made!.id };
    }, stands);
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

/** A file newly put on a part must be one of this ministry's ready private files that the planner may open. Ones already on the service stay as they are. */
async function checkFiles(tx: Transaction, tenantId: string, access: string, user: string, parts: readonly ServicePart[], had: ReadonlySet<string> = new Set()) {
  const wanted = [...new Set(parts.map((part) => part.fileId).filter((id): id is string => id !== null && !had.has(id)))];
  if (!wanted.length) return;
  const found = await tx.select({ id: files.id }).from(files).where(and(eq(files.tenantId, tenantId), inArray(files.id, wanted), eq(files.status, "ready"), eq(files.visibility, "private"), eq(files.socialUpload, false)));
  const ready = new Set(found.map((file) => file.id));
  const refused: string[] = [];
  for (const id of wanted) if (!ready.has(id.toLowerCase()) || !await mayReadAll(tx, tenantId, access, user, [id])) refused.push(id);
  // Only ids the person sent, so the editor can leave those out and save the rest. Nothing is stored by this request.
  if (refused.length) throw new AccessError(404, message("Errors.fileNotFound"), { reason: "files", files: refused.join(",") });
}

/** Saves the whole order at once, from the version the person was looking at. */
export function saveService(db: Database, user: string, tenant: string, id: string, raw: unknown) {
  return planning(db, user, tenant, async (tx, tenantId, access) => {
    const input = serviceInput.parse(raw), serviceId = uuid.parse(id);
    // The same lock as the roster's own changes, taken first so the two can't wait on each other.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('volunteer:' || ${tenantId}, 0))`);
    const [current] = await tx.select({ version: services.version, sharedAt: services.sharedAt }).from(services).where(and(eq(services.tenantId, tenantId), eq(services.id, serviceId), isNull(services.archivedAt))).for("update");
    if (!current) throw missing();
    if (current.version !== input.version) throw conflict();
    await checkRoles(tx, tenantId, input.parts);
    const had = await tx.select({ fileId: serviceParts.fileId }).from(serviceParts).where(and(eq(serviceParts.tenantId, tenantId), eq(serviceParts.serviceId, serviceId)));
    await checkFiles(tx, tenantId, access, user, input.parts, new Set(had.map((part) => part.fileId).filter((file): file is string => file !== null)));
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

export function saveServiceOrder(db: Database, user: string, tenant: string, raw: unknown, key?: unknown) {
  return planning(db, user, tenant, async (tx, tenantId) => {
    const input = newOrderInput.parse(raw);
    // The parts are part of what is compared: a changed order is never answered with the one saved before.
    const { parts } = await read(tx, tenantId, input.serviceId);
    return once(tx, { tenantId, userId: user, kind: "services.order", key, input: { ...input, parts } }, async () => {
      const [made] = await tx.insert(serviceOrders).values({ tenantId, name: input.name, parts, createdBy: user }).returning({ id: serviceOrders.id });
      return { id: made!.id };
    }, async (made) => (await tx.select({ id: serviceOrders.id }).from(serviceOrders).where(and(eq(serviceOrders.tenantId, tenantId), eq(serviceOrders.id, made)))).length > 0);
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
    // Match saveService, deleteService and changeVolunteerRoster so sharing cannot race or deadlock with roster changes.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('volunteer:' || ${tenantId}, 0))`);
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

/** The events this service can be linked to (the ones the person may see, from today on) and the one it is linked to. */
export async function serviceEventLink(db: Database, user: string, tenant: string, id: string, now = Date.now()) {
  const serviceId = uuid.parse(id);
  const linked = await planning(db, user, tenant, async (tx, tenantId) => {
    const [service] = await tx.select({ eventId: services.eventId }).from(services).where(and(eq(services.tenantId, tenantId), eq(services.id, serviceId), isNull(services.archivedAt)));
    if (!service) throw missing();
    return service.eventId;
  });
  if (!eventsEnabled()) return { event: null, choices: [] };
  const coming = await listComingEvents(db, user, tenant, now).catch(hidden([]));
  const name = (event: { id: string; title: string; startsAt: string }) => ({ id: event.id, title: event.title, startsAt: event.startsAt });
  // A linked event the person may not open is never named.
  const event = linked ? await getEvent(db, user, tenant, linked).then(name).catch(hidden(null)) : null;
  return { event, choices: coming.filter((entry) => entry.status !== "cancelled").map(name).sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(0, 50) };
}
const hidden = <T>(instead: T) => (error: unknown) => { if (error instanceof AccessError) return instead; throw error; };
export type ServiceEventLink = Awaited<ReturnType<typeof serviceEventLink>>;

/** Chooses or takes off the event. A link only: nothing of the order, the team or the event changes. */
export async function linkServiceEvent(db: Database, user: string, tenant: string, id: string, raw: unknown) {
  const serviceId = uuid.parse(id), { eventId } = z.strictObject({ eventId: z.uuid().nullable() }).parse(raw);
  // Only an event the person may open.
  if (eventId) await getEvent(db, user, tenant, eventId);
  return planning(db, user, tenant, async (tx, tenantId) => {
    const changed = await tx.update(services).set({ eventId }).where(and(eq(services.tenantId, tenantId), eq(services.id, serviceId), isNull(services.archivedAt))).returning({ id: services.id });
    if (!changed.length) throw missing();
    await tx.insert(auditLogs).values({ tenantId, actorId: user, action: eventId ? "service.event_link" : "service.event_unlink", targetId: serviceId });
    return { ok: true as const };
  });
}

/** The services linked to an event, for whoever plans services; anyone else gets none. */
export function servicesForEvent(db: Database, user: string, tenant: string, eventId: string) {
  return planning(db, user, tenant, (tx, tenantId) => tx.select({ id: services.id, title: services.title, startsAt: services.startsAt }).from(services)
    .where(and(eq(services.tenantId, tenantId), eq(services.eventId, uuid.parse(eventId)), isNull(services.archivedAt))).orderBy(asc(services.startsAt)).limit(20))
    .then((rows) => rows.map((row) => ({ ...row, startsAt: row.startsAt.toISOString() }))).catch(hidden([]));
}
