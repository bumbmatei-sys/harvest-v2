import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { changeMemberAccess } from "../../src/server/access";
import { listContacts } from "../../src/server/contacts";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { changeVolunteerRoster, getVolunteerRoster, volunteerNotifications } from "../../src/server/volunteer-roster";
import { withTenant, withUser } from "../../src/server/tenancy";

const owner = "roster-owner", admin = "roster-admin", member = "roster-member", otherMember = "roster-substitute", viewer = "roster-viewer";
const outsider = "roster-outsider", third = "roster-third";
const memberName = "Synthetic profile name";
const missing = { status: 404 };
const day = new Date(Date.now() + 172_800_000).toISOString().slice(0, 10);
const startsAt = `${day}T10:00:00Z`, endsAt = `${day}T11:30:00Z`;
const range = { from: day, to: day };
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, other: string, roleId: string, contactId: string, event: string;
const run = (who: string, data: unknown) => changeVolunteerRoster(f.db, who, tenant, data);
const roster = (who: string) => getVolunteerRoster(f.db, who, tenant, range);
const slot = (title: string, extra: Record<string, unknown> = {}) => run(admin, { action: "slot", title, startsAt, endsAt, roleId, needed: 1, open: true, ...extra });

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, admin, member, otherMember, viewer, outsider, third]
    .map(id => ({ id, name: id === member ? memberName : id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Roster ministry", "church")).tenantId;
  other = (await createWorkspace(f.db, outsider, "Outside ministry", "church")).tenantId;
  await f.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values ($1,$2,'admin'), ($1,$3,'member'), ($1,$4,'member'), ($1,$5,'viewer'), ($1,$6,'member')", [tenant, admin, member, otherMember, viewer, third]);
  contactId = (await f.admin.query("insert into contacts(tenant_id,name) values($1,'Synthetic volunteer') returning id", [tenant])).rows[0].id;
  await f.admin.query("insert into contacts(tenant_id,id,name) values($1,$2,'Foreign contact with the same ID')", [other, contactId]);
  event = randomUUID();
  await f.admin.query("insert into events(tenant_id,id,title,time_zone,starts_at,ends_at) values($1,$2,'Foreign event','UTC',$3,$4)", [other, event, startsAt, endsAt]);
  roleId = (await run(owner, { action: "role", name: "Welcome team", department: "volunteers" })).id!;
}, 120_000);
afterAll(async () => { await f?.close(); });

it("isolates ministries, hides CRM people and notes from members, and enforces event scope", async () => {
  const volunteer = await run(admin, { action: "volunteer", roleId, contactId, startDate: day, note: "Staff note" });
  const registered = await run(owner, { action: "volunteer", roleId, userId: member, startDate: day, note: "Staff note" });
  await expect(slot("Wrong event", { eventId: event })).rejects.toMatchObject(missing);
  const ownEvent = randomUUID();
  await f.admin.query("insert into events(tenant_id,id,title,time_zone,starts_at,ends_at) values($1,$2,'Local event','UTC',$3,$4)", [tenant, ownEvent, startsAt, endsAt]);
  const linked = await slot("Linked event", { eventId: ownEvent, needed: 2 });
  expect(linked).toHaveProperty("eventId", ownEvent);
  const crmAssignment = await run(admin, { action: "assign", slotId: linked.id, volunteerId: volunteer.id });
  const memberAssignment = await run(admin, { action: "assign", slotId: linked.id, userId: member });
  const staffRoster = await roster(admin);
  expect(staffRoster.volunteers).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: volunteer.id, contactId, note: "Staff note", displayName: "Synthetic volunteer" }),
    expect.objectContaining({ id: registered.id, userId: member, displayName: memberName }),
  ]));
  expect(staffRoster.assignments).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: crmAssignment.id, displayName: "Synthetic volunteer" }),
    expect.objectContaining({ id: memberAssignment.id, displayName: memberName }),
  ]));
  const visible = await roster(member);
  expect(visible.volunteers).toBeUndefined();
  expect(visible.assignments).toEqual([expect.objectContaining({ id: memberAssignment.id, displayName: memberName })]);
  // A CRM-only assignee contributes to the count without a row or display name.
  expect(visible.assignments.find(row => row.id === crmAssignment.id)?.displayName ?? null).toBeNull();
  expect(visible.slots[0]).toMatchObject({ needed: 2, filled: 2 });
  await expect(roster(outsider)).rejects.toMatchObject(missing);
  const outsideRoster = await getVolunteerRoster(f.db, outsider, other, range);
  expect(outsideRoster.assignments).toEqual([]);
  expect(outsideRoster.volunteers).toEqual([]);
  await expect(roster(viewer)).rejects.toMatchObject(missing);
  await expect(run(member, { action: "role", name: "Invalid staff action" })).rejects.toMatchObject(missing);
  const direct = await withUser(f.db, outsider, async tx => {
    await tx.execute(sql`select set_config('app.tenant_id',${tenant},true)`);
    return tx.execute(sql`select * from volunteer_roles`);
  });
  expect(direct.rows).toEqual([]);
  await run(admin, { action: "remove", slotId: linked.id, assignmentId: memberAssignment.id });
});

it("serializes capacity and returns warnings for unavailable and overlapping assignments", async () => {
  const first = await slot("First");
  const second = await slot("Second");
  await run(member, { action: "availability", date: day, unavailable: true });
  expect(await run(admin, { action: "assign", slotId: first.id, userId: member })).toMatchObject({ warnings: ["unavailable"] });
  expect(await run(member, { action: "signup", slotId: second.id })).toMatchObject({ warnings: ["unavailable", "double_booked"] });
  await expect(run(otherMember, { action: "signup", slotId: second.id })).rejects.toMatchObject({ status: 409, details: { code: "full" } });
  const race = await slot("Concurrent slot");
  const outcomes = await Promise.allSettled([
    run(member, { action: "signup", slotId: race.id }), run(otherMember, { action: "signup", slotId: race.id }),
  ]);
  expect(outcomes.map(result => result.status).sort()).toEqual(["fulfilled", "rejected"]);
  expect((await roster(member)).assignments.every(row => row.userId === member)).toBe(true);
});

const assigned = async (slotId: string | undefined) => (await f.admin.query(
  "select user_id from volunteer_assignments where tenant_id=$1 and slot_id=$2 order by user_id", [tenant, slotId])).rows.map(row => row.user_id);

it("makes the named replacement accept a swap before staff can approve it", async () => {
  const shift = await slot("Accept first");
  await run(member, { action: "signup", slotId: shift.id });
  const swap = await run(member, { action: "swap", slotId: shift.id, replacementUserId: otherMember });
  expect((await volunteerNotifications(f.db, otherMember, tenant)).items).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: "volunteer_swap_requested", slotId: shift.id }),
  ]));
  expect((await roster(otherMember)).requests).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: swap.id, replacementUserId: otherMember, state: "pending", replacementAcceptedAt: null }),
  ]));
  // Staff cannot approve before the replacement accepts.
  await expect(run(admin, { action: "approve", requestId: swap.id })).rejects.toMatchObject({ status: 409, details: { code: "awaiting_replacement" } });
  // Nobody else can answer for the replacement: not a third member, not the requester, not staff.
  for (const who of [third, member, admin, owner]) {
    await expect(run(who, { action: "accept_swap", requestId: swap.id })).rejects.toMatchObject(missing);
    await expect(run(who, { action: "decline_swap", requestId: swap.id })).rejects.toMatchObject(missing);
  }
  expect(await assigned(shift.id)).toEqual([member]);
  await run(otherMember, { action: "accept_swap", requestId: swap.id });
  await expect(run(otherMember, { action: "accept_swap", requestId: swap.id })).rejects.toMatchObject({ status: 409 });
  expect(await assigned(shift.id)).toEqual([member]);
  await run(admin, { action: "approve", requestId: swap.id });
  expect(await assigned(shift.id)).toEqual([otherMember]);
});

it("keeps the original assignment when the replacement declines", async () => {
  const shift = await slot("Decline keeps");
  await run(member, { action: "signup", slotId: shift.id });
  const swap = await run(member, { action: "swap", slotId: shift.id, replacementUserId: otherMember });
  await run(otherMember, { action: "decline_swap", requestId: swap.id });
  expect((await f.admin.query("select state from volunteer_requests where id=$1", [swap.id])).rows[0].state).toBe("declined");
  expect(await assigned(shift.id)).toEqual([member]);
  await expect(run(admin, { action: "approve", requestId: swap.id })).rejects.toMatchObject({ status: 409 });
  await expect(run(otherMember, { action: "accept_swap", requestId: swap.id })).rejects.toMatchObject({ status: 409 });
  expect(await assigned(shift.id)).toEqual([member]);
  expect((await volunteerNotifications(f.db, member, tenant)).items).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: "volunteer_changed", slotId: shift.id }),
  ]));
  // A new request can follow the closed one.
  await run(member, { action: "swap", slotId: shift.id, replacementUserId: third });
});

it("checks capacity and booking again at the moment of an accepted swap", async () => {
  const shift = await slot("Swap checks", { needed: 2 });
  const overlap = await slot("Overlapping");
  await run(member, { action: "signup", slotId: shift.id });
  const swap = await run(member, { action: "swap", slotId: shift.id, replacementUserId: third });
  await run(third, { action: "accept_swap", requestId: swap.id });
  // After accepting, the replacement took the other place in the same slot.
  await run(third, { action: "signup", slotId: shift.id });
  await expect(run(admin, { action: "approve", requestId: swap.id })).rejects.toMatchObject({ status: 409, details: { code: "conflict" } });
  await run(admin, { action: "remove", slotId: shift.id, assignmentId: (await f.admin.query(
    "select id from volunteer_assignments where slot_id=$1 and user_id=$2", [shift.id, third])).rows[0].id });
  // Capacity shrank below what the slot already holds (an edge the staff form refuses; forced here).
  await run(admin, { action: "assign", slotId: shift.id, userId: otherMember });
  await f.admin.query("update volunteer_slots set needed = 1 where id = $1", [shift.id]);
  await expect(run(admin, { action: "approve", requestId: swap.id })).rejects.toMatchObject({ status: 409, details: { code: "full" } });
  await f.admin.query("update volunteer_slots set needed = 2 where id = $1", [shift.id]);
  // The replacement is now booked in an overlapping slot: the swap goes ahead with the warning.
  await run(third, { action: "signup", slotId: overlap.id });
  expect(await run(admin, { action: "approve", requestId: swap.id })).toMatchObject({ warnings: ["double_booked"] });
  expect(await assigned(shift.id)).toEqual([otherMember, third].sort());
});

it("resolves swap and decline requests, queues data-only reminders and hides archived roles", async () => {
  const shift = await slot("Swap shift");
  await run(member, { action: "signup", slotId: shift.id });
  const swap = await run(member, { action: "swap", slotId: shift.id, replacementUserId: otherMember });
  await expect(run(otherMember, { action: "approve", requestId: swap.id })).rejects.toMatchObject(missing);
  await run(otherMember, { action: "accept_swap", requestId: swap.id });
  await run(admin, { action: "approve", requestId: swap.id });
  expect((await roster(otherMember)).assignments.some(row => row.slotId === shift.id)).toBe(true);
  const dueAt = `${day}T08:00:00Z`;
  for (let i = 0; i < 2; i++) await run(admin, { action: "reminder", slotId: shift.id, dueAt });
  const reminders = await volunteerNotifications(f.db, otherMember, tenant);
  expect(reminders.items?.filter(notice => notice.kind === "volunteer_reminder")).toHaveLength(1);
  const decline = await run(otherMember, { action: "decline", slotId: shift.id });
  await run(owner, { action: "approve", requestId: decline.id });
  expect((await roster(member)).slots.find(row => row.id === shift.id)).toMatchObject({ filled: 0 });
  expect((await volunteerNotifications(f.db, member, tenant)).items).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: "volunteer_changed", slotId: shift.id }),
  ]));
  await run(owner, { action: "role", id: roleId, name: "Welcome team", archived: true });
  const visible = await roster(member);
  expect(visible.roles).toEqual([]);
  expect(visible.slots).toEqual([]);
  await expect(run(member, { action: "signup", slotId: shift.id })).rejects.toMatchObject(missing);
  await expect(f.workerPool.query("select * from volunteer_slots")).rejects.toMatchObject({ code: "42501" });
});

it("enforces the collaborator grant in roster row policies and the assignment operation", async () => {
  const manager = "roster-manager", reader = "roster-reader", noGrant = "roster-no-grant";
  await f.db.insert(users).values([manager, reader, noGrant].map(id => ({ id, name: id, email: `${id}@example.invalid` })));
  for (const userId of [manager, reader, noGrant]) await putMember(f.db, owner, tenant, `${userId}@example.invalid`, "member");
  await changeMemberAccess(f.db, owner, tenant, { userId: manager, role: "collaborator", grants: { volunteers: "manage" } });
  await changeMemberAccess(f.db, owner, tenant, { userId: reader, role: "collaborator", grants: { volunteers: "view" } });
  await changeMemberAccess(f.db, owner, tenant, { userId: noGrant, role: "collaborator", grants: { campaigns: "view" } });

  const role = await run(manager, { action: "role", name: "Synthetic setup team" });
  const shift = await run(manager, { action: "slot", roleId: role.id, title: "Synthetic setup shift", startsAt, endsAt, needed: 2 });
  const memberAssignment = await run(manager, { action: "assign", slotId: shift.id, userId: member });
  const volunteer = await run(admin, { action: "volunteer", roleId: role.id, contactId, startDate: day });
  const crmAssignment = await run(manager, { action: "assign", slotId: shift.id, volunteerId: volunteer.id });
  await expect(listContacts(f.db, manager, tenant)).rejects.toMatchObject({ status: 403 });
  const managed = await roster(manager);
  expect(managed.assignments).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: memberAssignment.id, displayName: memberName }),
    expect.objectContaining({ id: crmAssignment.id, displayName: "Synthetic volunteer" }),
  ]));
  expect(managed.volunteers).toContainEqual(expect.objectContaining({ id: volunteer.id, displayName: "Synthetic volunteer" }));
  const crmVisibility = await withUser(f.db, manager, async tx => {
    await tx.execute(sql`select set_config('app.tenant_id',${tenant},true)`);
    const direct = await tx.execute(sql`select name from contacts where tenant_id=${tenant}::uuid and id=${contactId}::uuid`);
    const foreign = await tx.execute(sql`select * from public.volunteer_contact_names(${other}::uuid)`);
    return [direct.rows, foreign.rows];
  });
  expect(crmVisibility).toEqual([[], []]);

  const readAssignments = (actor: string) => withUser(f.db, actor, async tx => {
    await tx.execute(sql`select set_config('app.tenant_id',${tenant},true)`);
    return tx.execute(sql`select user_id from volunteer_assignments where tenant_id=${tenant}::uuid and slot_id=${shift.id}::uuid and user_id is not null`);
  });
  for (const actor of [owner, admin, manager]) {
    expect((await readAssignments(actor)).rows).toEqual([{ user_id: member }]);
    expect((await roster(actor)).slots.find(row => row.id === shift.id)).toMatchObject({ filled: 2 });
  }
  for (const actor of [reader, noGrant]) {
    expect((await readAssignments(actor)).rows).toEqual([]);
    await expect(run(actor, { action: "role", id: role.id, name: "Refused update" })).rejects.toMatchObject(missing);
  }
  const visible = await roster(reader);
  expect(visible.roles).toContainEqual(expect.objectContaining({ id: role.id, name: "Synthetic setup team" }));
  expect(visible.slots.find(row => row.id === shift.id)).toMatchObject({ filled: 2 });
  expect(visible.assignments).toEqual([]);
  expect(visible.volunteers).toBeUndefined();
  await expect(roster(noGrant)).rejects.toMatchObject(missing);
});

it("records one tenant-scoped audit event for each roster command that writes", async () => {
  const events = () => f.admin.query("select id, actor_id, action, target_id, metadata, created_at from audit_logs where tenant_id = $1 and action like 'volunteers.%'", [tenant]);
  async function logged(who: string, input: { action: string; [key: string]: unknown }, fields: string[]) {
    const known = new Set((await events()).rows.map(row => row.id));
    const result = await run(who, input);
    const added = (await events()).rows.filter(row => !known.has(row.id));
    expect(added).toEqual([{
      id: expect.anything(), actor_id: who, action: `volunteers.${input.action}`,
      target_id: result.id ?? input.assignmentId ?? input.slotId ?? null,
      metadata: { fields }, created_at: expect.any(Date),
    }]);
    return result.id;
  }
  const role = await logged(admin, { action: "role", name: "Synthetic audit role" }, ["name", "description", "department", "archived"]);
  await logged(admin, { action: "role", id: role, name: "Synthetic revised role" }, ["name"]);
  const person = { action: "volunteer", roleId: role, userId: member, startDate: day };
  const volunteer = await logged(admin, person, ["roleId", "userId", "contactId", "startDate", "endDate", "note"]);
  await logged(admin, { ...person, id: volunteer, note: "Synthetic private note" }, ["note"]);
  const shift = { action: "slot", roleId: role, title: "Synthetic shift", startsAt, endsAt, needed: 2, open: true };
  const slotId = await logged(admin, shift, ["roleId", "eventId", "title", "needed", "open", "startsAt", "endsAt", "serviceDate"]);
  await logged(admin, { ...shift, id: slotId, title: "Updated shift" }, ["title"]);
  const assignmentId = await logged(admin, { action: "assign", slotId, userId: member }, ["assignments"]);
  await logged(admin, { action: "reminder", slotId, dueAt: `${day}T09:00:00Z` }, ["reminders"]);
  const declined = await logged(member, { action: "decline", slotId }, ["requests"]);
  await logged(admin, { action: "reject", requestId: declined }, ["requestState"]);
  const withdrawn = await logged(member, { action: "decline", slotId }, ["requests"]);
  await logged(member, { action: "withdraw", requestId: withdrawn }, ["requestState"]);
  const swap = await logged(member, { action: "swap", slotId, replacementUserId: otherMember }, ["requests"]);
  await logged(otherMember, { action: "decline_swap", requestId: swap }, ["requestState"]);
  const accepted = await logged(member, { action: "swap", slotId, replacementUserId: otherMember }, ["requests"]);
  const beforeRefusal = (await events()).rows.length;
  await expect(run(admin, { action: "approve", requestId: accepted })).rejects.toMatchObject({ status: 409 });
  await expect(run(outsider, { action: "remove", slotId, assignmentId })).rejects.toMatchObject(missing);
  expect((await events()).rows).toHaveLength(beforeRefusal);
  await logged(otherMember, { action: "accept_swap", requestId: accepted }, ["replacementAcceptedAt"]);
  await logged(admin, { action: "approve", requestId: accepted }, ["requestState", "assignments"]);
  const signup = await logged(member, { action: "signup", slotId }, ["assignments"]);
  await logged(admin, { action: "remove", slotId, assignmentId: signup }, ["assignments", "requestState"]);
  await logged(third, { action: "availability", date: day, unavailable: true }, ["unavailableDate"]);
  await logged(third, { action: "availability", date: day, unavailable: false }, ["unavailableDate"]);
  const beforeNotices = (await events()).rows.length;
  const done = await volunteerNotifications(f.db, member, tenant, { ids: "all" });
  expect(done.updated).toBeGreaterThan(0);
  await volunteerNotifications(f.db, member, tenant, { ids: "all" });
  const afterNotices = (await events()).rows;
  expect(afterNotices).toHaveLength(beforeNotices + 1);
  expect(afterNotices).toEqual(expect.arrayContaining([expect.objectContaining({
    actor_id: member, action: "volunteers.notices.read", metadata: { fields: ["readAt"], count: done.updated },
  })]));
  const outside = await withTenant(f.db, outsider, other, "workspace:read", tx =>
    tx.execute(sql`select id from audit_logs where tenant_id = ${tenant} and action like 'volunteers.%'`));
  expect(outside.rows).toEqual([]);
});

const serving = async (role: string) => (await f.admin.query(
  "select coalesce(user_id, contact_id::text) as person, start_date::text, end_date::text from volunteers where tenant_id=$1 and role_id=$2 order by person", [tenant, role])).rows;

it("creates a team with its people in one step, all or nothing", async () => {
  const team = await run(admin, { action: "role", name: "Synthetic hosting team", people: [{ userId: member }, { contactId }, { userId: member }] });
  expect((await serving(team.id!)).map((row) => row.person).sort()).toEqual([contactId, member].sort());
  const before = (await roster(admin)).roles.length;
  for (const person of [{ userId: viewer }, { userId: outsider }, { contactId: randomUUID() }]) {
    await expect(run(admin, { action: "role", name: "Synthetic refused team", people: [{ userId: third }, person] })).rejects.toMatchObject(missing);
  }
  expect((await roster(admin)).roles).toHaveLength(before);
  await expect(run(member, { action: "role", name: "Synthetic member team", people: [{ userId: member }] })).rejects.toMatchObject(missing);
  // People are only given while the team is created; an edit never changes who serves.
  expect(() => run(admin, { action: "role", id: team.id, name: "Synthetic hosting team", people: [{ userId: third }] })).toThrow();
});

it("adds a person to a team once, and a stopped person can be added again", async () => {
  const team = await run(admin, { action: "role", name: "Synthetic parking team" });
  const add = () => run(admin, { action: "volunteer", roleId: team.id, userId: member, startDate: day });
  const [first, second] = await Promise.all([add(), add()]);
  expect(second.id).toBe(first.id);
  expect(await serving(team.id!)).toHaveLength(1);
  // Stopped on the day they were added: the service ends the day before it started, so it never counts.
  const previous = new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  await run(admin, { action: "volunteer", id: first.id, roleId: team.id, userId: member, startDate: day, endDate: previous });
  expect((await add()).id).not.toBe(first.id);
  expect(await serving(team.id!)).toHaveLength(2);
  const twoBefore = new Date(Date.parse(`${day}T00:00:00Z`) - 2 * 86_400_000).toISOString().slice(0, 10);
  expect(() => run(admin, { action: "volunteer", id: first.id, roleId: team.id, userId: member, startDate: day, endDate: twoBefore })).toThrow();
});

const shift = (days: number) => new Date(Date.parse(new Date().toISOString().slice(0, 10) + "T00:00:00Z") + days * 86_400_000).toISOString().slice(0, 10);
const insertRecord = (role: string, user: string, start: string, end: string | null) => f.admin.query("insert into volunteers(tenant_id,role_id,user_id,start_date,end_date) values($1,$2,$3,$4,$5) returning id", [tenant, role, user, start, end]).then((result) => result.rows[0].id as string);

it("decides who already serves by today in the ministry's zone, and keeps someone re-added before their last day", async () => {
  const team = await run(admin, { action: "role", name: "Synthetic midnight team" });
  // A page left open since yesterday: the record ended yesterday, so adding again must add, whatever date the page sends.
  const ended = await insertRecord(team.id!, member, shift(-5), shift(-1));
  expect((await run(admin, { action: "volunteer", roleId: team.id, userId: member, startDate: shift(-1) })).id).not.toBe(ended);
  // Someone whose record ends today or later stays on that record, without the end date.
  for (const [user, end] of [[otherMember, shift(0)], [third, shift(3)]] as const) {
    const due = await insertRecord(team.id!, user, shift(-5), end);
    expect(await run(admin, { action: "volunteer", roleId: team.id, userId: user, startDate: shift(0) })).toMatchObject({ id: due, endDate: null });
    expect((await f.admin.query("select count(*)::int as n from audit_logs where tenant_id=$1 and target_id=$2 and action='volunteers.volunteer'", [tenant, due])).rows[0].n).toBe(1);
  }
});

it("stops every open record of a person on the team at once", async () => {
  const team = await run(admin, { action: "role", name: "Synthetic doubled team" });
  const first = await insertRecord(team.id!, member, shift(-9), null);
  const second = await insertRecord(team.id!, member, shift(0), null);
  await run(admin, { action: "volunteer", id: first, roleId: team.id, userId: member, startDate: shift(-9), endDate: shift(-1) });
  const rows = (await f.admin.query("select id, end_date::text as end from volunteers where tenant_id=$1 and role_id=$2", [tenant, team.id])).rows;
  expect(rows.find((row) => row.id === first)?.end).toBe(shift(-1));
  expect(rows.find((row) => row.id === second)?.end).toBe(shift(-1));
});
