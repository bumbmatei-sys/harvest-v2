import { and, asc, desc, eq, getTableColumns, gt, gte, inArray, isNull, lte, or, sql, sum } from "drizzle-orm";
import { once } from "./once";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import {
  contacts, crmNotifications, volunteerAssignments, volunteerAvailability, volunteerRequests, volunteerRoles, volunteerSlots, volunteers,
  users, workspaceMembers, workspaces, services, serviceParts, serviceSharedParts } from "../db/schema";
import { requestsRange, zonedToday } from "../lib/volunteer-roster-ui";
import { message } from "../i18n/messages";
import { departmentKeys } from "../lib/campaign-wizard";
import { audit, changedFields } from "./audit";
import { pgCode } from "./contacts";
import { mergeSave } from "./changed-meanwhile";
import { shiftShape } from "../lib/volunteer-roster-ui";
import { AccessError, can, type Permission } from "./permissions";
import { teamTimes } from "./services";
import { withTenant } from "./tenancy";

const uuid = z.uuid();
const day = z.iso.date();
const time = z.iso.datetime({ offset: true });
const userId = z.string().min(1).max(128);
const label = z.string().trim().min(1).max(120);
const noticeKinds = ["volunteer_assigned", "volunteer_changed", "volunteer_reminder", "volunteer_cancelled", "volunteer_swap_requested", "serving_unavailable"] as const;
const notFound = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
const staff = (role: string) => role === "owner" || role === "admin";
const conflict = (code: string) => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { code });
const person = z.union([z.strictObject({ userId }), z.strictObject({ contactId: uuid })]);
const dayBefore = (value: string) => new Date(Date.parse(`${value}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
// One read holds at most a little over a year of shifts and what hangs off them; the screens ask for a week, a month or a few months.
const rosterDays = 370;
const fromTo = z.strictObject({ from: day, to: day }).refine(range => range.from <= range.to && Date.parse(range.to) - Date.parse(range.from) < rosterDays * 86_400_000);
/** A stretch of days, or everything of one service wherever its shifts are. */
const rosterRange = z.union([fromTo, z.strictObject({ serviceId: uuid })]);

const commandInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("role"), id: uuid.optional(), name: label, description: z.string().trim().max(2000).default(""),
    department: z.enum(departmentKeys).nullable().default(null), archived: z.boolean().default(false),
    /** What the form started from, so a newer save by somebody else is not written over. */
    was: z.strictObject({ name: z.string(), description: z.string(), department: z.string().nullable(), archived: z.boolean() }).partial().optional(),
    // Only while the team is created: its first people, saved with it.
    people: z.array(person).max(50).optional() }).refine(p => !p.id || !p.people),
  z.strictObject({ action: z.literal("volunteer"), id: uuid.optional(), roleId: uuid, userId: userId.optional(), contactId: uuid.optional(),
    startDate: day, endDate: day.nullable().default(null), note: z.string().trim().max(2000).nullable().default(null) })
    .refine(p => Boolean(p.userId) !== Boolean(p.contactId) && (!p.endDate || p.endDate >= dayBefore(p.startDate))),
  z.strictObject({ action: z.literal("slot"), id: uuid.optional(), eventId: uuid.nullable().default(null), /** A shift of one service's team (0339); set when it is made and never moved. */ serviceId: uuid.nullable().default(null), roleId: uuid,
    title: label, startsAt: time, endsAt: time, needed: z.number().int().min(1).max(500), open: z.boolean().default(false),
    was: z.strictObject({ roleId: uuid, title: z.string(), startsAt: time, endsAt: time, needed: z.number(), open: z.boolean() }).partial().optional() })
    .refine(p => Date.parse(p.startsAt) < Date.parse(p.endsAt) && !(p.eventId && p.serviceId)),
  z.strictObject({ action: z.literal("assign"), slotId: uuid, userId: userId.optional(), volunteerId: uuid.optional() })
    .refine(p => Boolean(p.userId) !== Boolean(p.volunteerId)),
  z.strictObject({ action: z.literal("remove"), slotId: uuid, assignmentId: uuid }),
  // How many a service's shift needs, and nothing else: its name and time belong to the service.
  z.strictObject({ action: z.literal("places"), slotId: uuid, needed: z.number().int().min(1).max(500), was: z.strictObject({ needed: z.number() }).optional() }),
  // Founder decision 22 Dec 2026: no self sign-up and no open swaps; "I can't serve" is a request to the leader.
  z.strictObject({ action: z.literal("decline"), slotId: uuid }),
  z.strictObject({ action: z.enum(["approve", "reject", "withdraw"]), requestId: uuid }),
  z.strictObject({ action: z.literal("availability"), date: day, unavailable: z.boolean() }),
  z.strictObject({ action: z.literal("reminder"), slotId: uuid, dueAt: time }),
  // Calls a shift off: the people on it are told, with the message if one was written.
  z.strictObject({ action: z.literal("cancel"), slotId: uuid, message: z.string().trim().max(500).default("") }),
  // Only for a shift nobody is on or has asked about.
  z.strictObject({ action: z.literal("delete"), slotId: uuid }),
]);

type RosterAction = { outcome: string; /** A reminder: whether anyone who had none got one, and when not, whether somebody already had one. */ sent?: boolean; already?: boolean; id?: string; warnings?: ("unavailable" | "double_booked")[]; counts?: Record<string, number> };

const rosterOperationFields = {
  assign: ["assignments"], remove: ["assignments", "requestState"],
  decline: ["requests"], approve: ["requestState", "assignments"],
  reject: ["requestState"], withdraw: ["requestState"], reminder: ["reminders"], cancel: ["cancelledAt", "cancelMessage"], delete: ["shift"],
};

/** A member's records and an invited person's (no membership) name the same account. */
const account = (id: string) => or(eq(volunteers.userId, id), eq(volunteers.accountId, id));

/** A team takes only this ministry's own members and its own, not erased, People records. */
async function checkPerson(tx: Transaction, tenant: string, who: { userId?: string; contactId?: string }) {
  if (who.contactId) {
    const [found] = await tx.select({ id: contacts.id }).from(contacts).where(and(
      eq(contacts.tenantId, tenant), eq(contacts.id, who.contactId), isNull(contacts.erasedAt),
    ));
    if (!found) throw notFound();
  } else if (who.userId) {
    const [membership] = await tx.select({ role: workspaceMembers.roleId }).from(workspaceMembers).where(and(
      eq(workspaceMembers.tenantId, tenant), eq(workspaceMembers.userId, who.userId),
    ));
    if (!membership || (!staff(membership.role) && membership.role !== "member")) throw notFound();
  }
}

/** A service's shift takes its name and times from the service as stored, never from the screen that asked: what the team sees once it is shared (a newer name
 * or time is a draft until then), the service itself before. */
async function serviceShift(tx: Transaction, tenant: string, serviceId: string) {
  const [service] = await tx.select({ title: services.title, startsAt: services.startsAt, arriveMinutes: services.arriveMinutes,
    shared: { title: services.sharedTitle, startsAt: services.sharedStartsAt, arriveMinutes: services.sharedArriveMinutes } }).from(services)
    .where(and(eq(services.tenantId, tenant), eq(services.id, serviceId), isNull(services.archivedAt)));
  if (!service) throw notFound();
  const { shared } = service, isShared = Boolean(shared?.title && shared.startsAt);
  const parts = isShared ? serviceSharedParts : serviceParts;
  const [total] = await tx.select({ minutes: sum(parts.minutes) }).from(parts).where(and(eq(parts.tenantId, tenant), eq(parts.serviceId, serviceId)));
  const from = isShared ? { title: shared!.title!, startsAt: shared!.startsAt!, arriveMinutes: shared!.arriveMinutes } : service;
  return { title: from.title, ...teamTimes(from.startsAt, from.arriveMinutes, Number(total?.minutes ?? 0)) };
}

async function zoneOf(tx: Transaction, tenant: string) {
  const [workspace] = await tx.select({ zone: workspaces.timeZone }).from(workspaces).where(eq(workspaces.tenantId, tenant));
  return workspace.zone;
}
const dayIn = (zone: string, at: Date) => new Intl.DateTimeFormat("fr-CA", { dateStyle: "short", timeZone: zone }).format(at);

async function inRoster<T>(db: Database, user: string, tenant: string, run: (tx: Transaction, tenant: string, role: string) => Promise<T>,
  permission: Extract<Permission, `volunteers:${string}`> = "volunteers:participate") {
  try {
    return await withTenant(db, user, uuid.parse(tenant), permission, (tx, id, _effective, access) => run(tx, id, access));
  } catch (error) {
    if (error instanceof AccessError && error.status === 403) throw notFound();
    throw error;
  }
}

async function apply(tx: Transaction, tenant: string, action: string, values: { slot?: string; target?: string; id?: string; due?: string } = {}) {
  const { rows: [row] } = await tx.execute<{ result: RosterAction }>(sql`
    select public.volunteer_change(${tenant}::uuid,${action},${values.slot ?? null}::uuid,${values.target ?? null},
      ${values.id ?? null}::uuid,${values.due ?? null}::timestamptz) as result`);
  if (row.result.outcome === "missing") throw notFound();
  if (row.result.outcome !== "ok") throw conflict(row.result.outcome);
  return row.result;
}

export function getVolunteerRoster(db: Database, actor: string, tenant: string, range: unknown) {
  const wanted = rosterRange.parse(range);
  return inRoster(db, actor, tenant, async (tx, scope, role) => {
    const roles = await tx.select().from(volunteerRoles).where(eq(volunteerRoles.tenantId, scope)).orderBy(asc(volunteerRoles.name));
    const slots = await tx.select().from(volunteerSlots).where(and(
      eq(volunteerSlots.tenantId, scope),
      "serviceId" in wanted ? eq(volunteerSlots.serviceId, wanted.serviceId) : and(gte(volunteerSlots.serviceDate, wanted.from), lte(volunteerSlots.serviceDate, wanted.to)),
      // An empty shift of a deleted service is not on the schedule.
      or(isNull(volunteerSlots.serviceId), sql`not public.service_gone(${volunteerSlots.tenantId}, ${volunteerSlots.serviceId})`),
    )).orderBy(asc(volunteerSlots.startsAt), asc(volunteerSlots.id));
    const counts = slots.length ? (await apply(tx, scope, "counts")).counts ?? {} : {};
    const ids = slots.map(slot => slot.id);
    const manage = can(role, "volunteers:manage");
    const contactNames = sql`public.volunteer_contact_names(${scope}::uuid) as roster_contact_names`;
    const contactName = sql`roster_contact_names.display_name`;
    const contactVolunteer = sql`roster_contact_names.volunteer_id`;
    // Start from the roster's existing row policies and join only the names of those people.
    const assignments = ids.length ? await tx.select({
      ...getTableColumns(volunteerAssignments),
      displayName: sql<string | null>`coalesce(${users.name}, ${contactName})`,
    }).from(volunteerAssignments)
      .leftJoin(volunteers, and(eq(volunteers.tenantId, volunteerAssignments.tenantId), eq(volunteers.id, volunteerAssignments.volunteerId)))
      .leftJoin(users, eq(users.id, sql`coalesce(${volunteerAssignments.userId}, ${volunteers.userId}, ${volunteers.accountId})`))
      .leftJoin(contactNames, eq(contactVolunteer, volunteers.id))
      .where(and(eq(volunteerAssignments.tenantId, scope), inArray(volunteerAssignments.slotId, ids))) : [];
    const requests = ids.length ? await tx.select().from(volunteerRequests)
      .where(and(eq(volunteerRequests.tenantId, scope), inArray(volunteerRequests.slotId, ids))) : [];
    const days = "serviceId" in wanted ? slots.map(slot => slot.serviceDate) : null;
    const availability = days && !days.length ? [] : await tx.select().from(volunteerAvailability).where(and(eq(volunteerAvailability.tenantId, scope),
      "serviceId" in wanted ? inArray(volunteerAvailability.unavailableDate, days!) : and(gte(volunteerAvailability.unavailableDate, wanted.from), lte(volunteerAvailability.unavailableDate, wanted.to))));
    const directory = manage ? await tx.select({
      ...getTableColumns(volunteers),
      displayName: sql<string | null>`coalesce(${users.name}, ${contactName})`,
    }).from(volunteers)
      .leftJoin(users, eq(users.id, sql`coalesce(${volunteers.userId}, ${volunteers.accountId})`))
      .leftJoin(contactNames, eq(contactVolunteer, volunteers.id))
      .where(eq(volunteers.tenantId, scope)) : undefined;
    // Someone who accepted an invitation has no membership: they read as that account, marked so the screen knows they are not a member.
    const people = directory?.map(({ accountId, ...row }) => ({ ...row, userId: row.userId ?? accountId, invited: accountId !== null }));
    // The number on the Requests tab: what its Pending list shows, so only shifts still to come in that window, not called off.
    const [ministry] = await tx.select({ timeZone: workspaces.timeZone }).from(workspaces).where(eq(workspaces.tenantId, scope));
    const [{ pending }] = await tx.select({ pending: sql<number>`count(*)::int` }).from(volunteerRequests)
      .innerJoin(volunteerSlots, and(eq(volunteerSlots.tenantId, volunteerRequests.tenantId), eq(volunteerSlots.id, volunteerRequests.slotId)))
      .where(and(eq(volunteerRequests.tenantId, scope), eq(volunteerRequests.state, "pending"), gt(volunteerSlots.startsAt, new Date()), isNull(volunteerSlots.cancelledAt),
        lte(volunteerSlots.serviceDate, requestsRange(zonedToday(ministry?.timeZone ?? "UTC")).to),
        or(isNull(volunteerSlots.serviceId), sql`not public.service_gone(${volunteerSlots.tenantId}, ${volunteerSlots.serviceId})`)));
    // A cancelled shift that nobody was on is gone; one with people stays, marked, for them and the leaders.
    return { roles, slots: slots.map(slot => ({ ...slot, filled: counts[slot.id] ?? 0 })).filter(slot => !slot.cancelledAt || slot.filled > 0 || !manage), assignments, requests, availability, volunteers: people, pending };
  }, "volunteers:manage");
}

export function changeVolunteerRoster(db: Database, actor: string, tenant: string, raw: unknown, key?: unknown) {
  const input = commandInput.parse(raw);
  // Everything else manages the roster. A person's own "can't serve" and away dates stay theirs; the database checks whose they are.
  // A reminder may also come from the team's leader; the database decides.
  const staffAction = !["decline", "withdraw", "availability", "reminder"].includes(input.action);
  return inRoster(db, actor, tenant, async (tx, scope) => {
    // Use the same lock as the assignment definer so role, availability and slot edits serialize with assignments.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('volunteer:' || ${scope}, 0))`);
    const { action } = input;
    const record = (id: string | null, fields: string[]) => audit(tx, scope, actor, `volunteers.${action}`, id, { fields });
    if (action === "availability") {
      const change = input.unavailable ? tx.insert(volunteerAvailability)
        .values({ tenantId: scope, userId: actor, unavailableDate: input.date }).onConflictDoNothing() :
        tx.delete(volunteerAvailability).where(and(eq(volunteerAvailability.tenantId, scope),
        eq(volunteerAvailability.userId, actor), eq(volunteerAvailability.unavailableDate, input.date)));
      const rows = await change.returning();
      if (rows.length) await record(null, ["unavailableDate"]);
      return { outcome: "ok" };
    }
    if (action === "role") {
      const { id, name, description, department, archived } = input;
      let data = { name, description, department, archived };
      const row = and(eq(volunteerRoles.tenantId, scope), id ? eq(volunteerRoles.id, id) : undefined);
      const [previous] = id ? await tx.select().from(volunteerRoles).where(row) : [];
      if (previous?.campaignId) throw notFound();
      if (previous) data = mergeSave<typeof data>(input.was as Partial<typeof data> | undefined, data, { name: previous.name, description: previous.description, department: previous.department as typeof department, archived: previous.archived });
      const write = async () => {
        const [saved] = id ? await tx.update(volunteerRoles).set(data).where(row).returning() :
          await tx.insert(volunteerRoles).values({ tenantId: scope, ...data }).returning();
        if (!saved) throw notFound();
        await record(saved.id, changedFields(data, previous));
        // One transaction with the team: a refused person leaves no half-made team. Each person once.
        const people = new Map((input.people ?? []).map(who => ["userId" in who ? `u:${who.userId}` : `c:${who.contactId}`, who]));
        if (people.size) {
          const startDate = dayIn(await zoneOf(tx, scope), new Date());
          for (const who of people.values()) {
            await checkPerson(tx, scope, who);
            const [added] = await tx.insert(volunteers).values({ tenantId: scope, roleId: saved.id, ...who, startDate }).returning();
            await audit(tx, scope, actor, "volunteers.volunteer", added.id, { fields: changedFields({ roleId: saved.id, ...who, startDate }) });
          }
        }
        return saved;
      };
      // A new team is made once per filled-in form; a change names the team it changes.
      // A team archived meanwhile is gone for this form: entered again, it is made again.
      return id ? write() : once(tx, { tenantId: scope, userId: actor, kind: "volunteers.role", key, input: { ...data, people: input.people } }, write,
        async (made) => (await tx.select({ id: volunteerRoles.id }).from(volunteerRoles).where(and(eq(volunteerRoles.tenantId, scope), eq(volunteerRoles.id, made), eq(volunteerRoles.archived, false)))).length > 0);
    }
    if (action === "volunteer") {
      const { id, roleId, userId, contactId, startDate, endDate, note } = input;
      const [active] = await tx.select().from(volunteerRoles).where(and(eq(volunteerRoles.tenantId, scope), eq(volunteerRoles.id, roleId)));
      if (!active || active.campaignId || (!id && active.archived)) throw notFound();
      const key = and(eq(volunteers.tenantId, scope), id ? eq(volunteers.id, id) : undefined, eq(volunteers.roleId, roleId));
      const [previous] = id ? await tx.select().from(volunteers).where(key) : [];
      // Editing names the record's own person; only someone being added has to be a member or a People record of this ministry.
      if (id && (!previous || (previous.userId ?? previous.accountId) !== (userId ?? null) || previous.contactId !== (contactId ?? null))) throw notFound();
      if (!id) await checkPerson(tx, scope, { userId, contactId });
      // Today in the ministry's time zone, decided here: a page left open past midnight sends yesterday's date.
      const today = dayIn(await zoneOf(tx, scope), new Date());
      // This person's records on the team that are still open: no end date, or one from today on that is not before the start.
      const open = and(eq(volunteers.tenantId, scope), eq(volunteers.roleId, roleId),
        userId ? account(userId) : eq(volunteers.contactId, contactId!),
        or(isNull(volunteers.endDate), and(gte(volunteers.endDate, today), gte(volunteers.endDate, volunteers.startDate))));
      // Adding someone who already serves answers with their record, so a double click or a retry never counts them twice. A record that was
      // due to end stays instead, so the person does not drop off the team on that day.
      if (!id) {
        const [current] = await tx.select().from(volunteers).where(open).orderBy(sql`${volunteers.endDate} desc nulls first`).limit(1);
        if (current) {
          if (!current.endDate || endDate) return current;
          const [kept] = await tx.update(volunteers).set({ endDate: null }).where(and(eq(volunteers.tenantId, scope), eq(volunteers.id, current.id))).returning();
          await record(kept.id, ["endDate"]);
          return kept;
        }
      }
      const data = { roleId, userId: userId ?? null, contactId: contactId ?? null, startDate, endDate, note };
      const edits = { startDate, endDate, note };
      const stopping = Boolean(endDate && endDate < today);
      // An invited person who was stopped comes back only by accepting a new invitation.
      if (previous?.accountId && previous.endDate && previous.endDate < today && !stopping) throw conflict("conflict");
      const [saved] = id ? await tx.update(volunteers).set(edits).where(key).returning() :
        await tx.insert(volunteers).values({ tenantId: scope, ...data }).returning();
      if (!saved) throw notFound();
      await record(saved.id, id ? changedFields(edits, previous) : changedFields(data));
      // Stopping someone ends every other open record of theirs on the team too, so an older duplicate cannot keep them serving.
      if (id && stopping) {
        for (const other of await tx.select().from(volunteers).where(open)) {
          const before = dayBefore(other.startDate);
          await tx.update(volunteers).set({ endDate: endDate! > before ? endDate : before }).where(and(eq(volunteers.tenantId, scope), eq(volunteers.id, other.id)));
          await record(other.id, ["endDate"]);
        }
        // An invited person's coming shifts on this team are freed with them.
        if (previous.accountId) {
          const coming = await tx.select({ id: volunteerAssignments.id, slotId: volunteerAssignments.slotId }).from(volunteerAssignments)
            .innerJoin(volunteerSlots, and(eq(volunteerSlots.tenantId, volunteerAssignments.tenantId), eq(volunteerSlots.id, volunteerAssignments.slotId)))
            .where(and(eq(volunteerAssignments.tenantId, scope), eq(volunteerAssignments.roleId, roleId),
              eq(volunteerAssignments.userId, previous.accountId), gt(volunteerSlots.startsAt, new Date()), isNull(volunteerSlots.cancelledAt)));
          for (const shift of coming) await apply(tx, scope, "remove", { slot: shift.slotId, id: shift.id });
        }
      }
      return saved;
    }
    if (action === "places") {
      const { slotId, needed } = input;
      const key = and(eq(volunteerSlots.tenantId, scope), eq(volunteerSlots.id, slotId), sql`${volunteerSlots.serviceId} is not null`);
      const [before] = await tx.select({ id: volunteerSlots.id, needed: volunteerSlots.needed }).from(volunteerSlots).where(key);
      if (!before) throw notFound();
      const places = mergeSave(input.was, { needed }, { needed: before.needed }).needed;
      if (places < ((await apply(tx, scope, "counts")).counts?.[slotId] ?? 0)) throw conflict("full");
      await tx.update(volunteerSlots).set({ needed: places }).where(key);
      await record(slotId, ["needed"]);
      return { id: slotId };
    }
    if (action === "slot") {
      const { id, eventId, serviceId, roleId, title, needed, open } = input;
      const [active] = await tx.select().from(volunteerRoles).where(and(eq(volunteerRoles.tenantId, scope), eq(volunteerRoles.id, roleId), eq(volunteerRoles.archived, false)));
      if (!active) throw notFound();
      if (eventId) {
        const { rows: [event] } = await tx.execute<{ outcome: string }>(sql`
          select public.events_operate(${scope}::uuid,${eventId}::uuid,'get','{}'::jsonb)->>'outcome' as outcome`);
        if (event?.outcome !== "ok") throw notFound();
      }
      const startsAt = new Date(input.startsAt), endsAt = new Date(input.endsAt);
      const serviceDate = dayIn(await zoneOf(tx, scope), startsAt);
      const data = { roleId, eventId, title, needed, open, startsAt, endsAt, serviceDate };
      if (!id) {
        if (serviceId) {
          const shift = await serviceShift(tx, scope, serviceId);
          Object.assign(data, shift, { serviceDate: dayIn(await zoneOf(tx, scope), shift.startsAt) });
          // Two planners, or a second press: a team is on a service once.
          const [already] = await tx.select().from(volunteerSlots).where(and(eq(volunteerSlots.tenantId, scope), eq(volunteerSlots.serviceId, serviceId), eq(volunteerSlots.roleId, roleId))).limit(1);
          if (already) return already;
        }
        return once(tx, { tenantId: scope, userId: actor, kind: "volunteers.shift", key, input: { ...data, serviceId } }, async () => {
          const [saved] = await tx.insert(volunteerSlots).values({ tenantId: scope, ...data, serviceId }).returning();
          await record(saved.id, changedFields(data));
          return saved;
        }, async (made) => (await tx.select({ id: volunteerSlots.id }).from(volunteerSlots).where(and(eq(volunteerSlots.tenantId, scope), eq(volunteerSlots.id, made), isNull(volunteerSlots.cancelledAt)))).length > 0);
      }
      const [before] = await tx.select().from(volunteerSlots).where(and(eq(volunteerSlots.tenantId, scope), eq(volunteerSlots.id, id)));
      if (!before || before.roleId !== roleId) throw notFound();
      if (before.cancelledAt) throw conflict("conflict");
      if (input.was && !before.serviceId) {
        const merged = mergeSave(shiftShape(input.was), shiftShape(data), shiftShape(before)) as Required<ReturnType<typeof shiftShape>>;
        const [from, to] = merged.when.split("/");
        Object.assign(data, { roleId: merged.roleId, title: merged.title, needed: merged.needed, open: merged.open, startsAt: new Date(`${from}Z`), endsAt: new Date(`${to}Z`) });
        data.serviceDate = dayIn(await zoneOf(tx, scope), data.startsAt);
      }
      // A service's shift keeps the service's name, day and time, whatever an older Volunteers page still shows: only the places change here.
      if (before.serviceId) Object.assign(data, { eventId: before.eventId, title: before.title, open: before.open, startsAt: before.startsAt, endsAt: before.endsAt, serviceDate: before.serviceDate });
      const filled = (await apply(tx, scope, "counts")).counts?.[id] ?? 0;
      if (data.needed < filled) throw conflict("full");
      const [saved] = await tx.update(volunteerSlots).set(data)
        .where(and(eq(volunteerSlots.tenantId, scope), eq(volunteerSlots.id, id))).returning();
      if (filled && (before.title !== data.title || before.startsAt.getTime() !== data.startsAt.getTime() || before.endsAt.getTime() !== data.endsAt.getTime() || before.eventId !== data.eventId)) {
        await apply(tx, scope, "announce", { slot: id });
      }
      await record(saved.id, changedFields(data, before));
      return saved;
    }
    const values = {
      slot: "slotId" in input ? input.slotId : undefined,
      target: action === "assign" ? input.userId : action === "cancel" ? input.message : undefined,
      id: "requestId" in input ? input.requestId : action === "assign" ? input.volunteerId : action === "remove" ? input.assignmentId : undefined,
      due: action === "reminder" ? input.dueAt : undefined,
    };
    const result = await apply(tx, scope, action, values);
    await record(result.id ?? values.id ?? values.slot ?? null, rosterOperationFields[action]);
    return result;
  }, staffAction ? "volunteers:manage" : "volunteers:participate").catch((error) => {
    // Two open records for one person on a team cannot exist.
    throw pgCode(error) === "23505" ? conflict("conflict") : error;
  });
}

export function volunteerNotifications(db: Database, actor: string, tenant: string, mark?: unknown) {
  return inRoster(db, actor, tenant, async (tx, scope) => {
    const own = and(eq(crmNotifications.tenantId, scope), eq(crmNotifications.recipientUserId, actor),
      inArray(crmNotifications.kind, [...noticeKinds]));
    if (mark !== undefined) {
      const ids = z.strictObject({ ids: z.union([z.literal("all"), z.array(uuid).min(1).max(100)]) }).parse(mark).ids;
      const done = await tx.update(crmNotifications).set({ readAt: new Date() }).where(and(
        own, isNull(crmNotifications.readAt), ids === "all" ? undefined : inArray(crmNotifications.id, ids),
      )).returning({ id: crmNotifications.id });
      if (done.length) await audit(tx, scope, actor, "volunteers.notices.read", null, { fields: ["readAt"], count: done.length });
      return { updated: done.length };
    }
    const notices = await tx.select({ id: crmNotifications.id, slotId: crmNotifications.volunteerSlotId, kind: crmNotifications.kind,
      dueAt: crmNotifications.dueAt, readAt: crmNotifications.readAt, createdAt: crmNotifications.createdAt })
      .from(crmNotifications).where(own).orderBy(desc(crmNotifications.createdAt), desc(crmNotifications.id)).limit(50);
    return { items: notices };
  });
}
