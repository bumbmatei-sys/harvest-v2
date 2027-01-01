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
import { ministryFeed } from "../../src/server/notification-feed";
import { listPersonalServing } from "../../src/server/personal-serving";
import { changeOwnServing, servingMine } from "../../src/server/serving";
import { withTenant, withUser } from "../../src/server/tenancy";
import { callAs } from "../helpers/definer-call";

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
const asMember = (who: string, query: ReturnType<typeof sql>) => withUser(f.db, who, async tx => {
  await tx.execute(sql`select set_config('app.tenant_id',${tenant},true)`);
  return (await tx.execute(query)).rows;
});
const slot = (title: string, extra: Record<string, unknown> = {}) => run(admin, { action: "slot", title, startsAt, endsAt, roleId, needed: 1, open: true, ...extra });

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true, connections: 8 });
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

it("reads at most a little over a year of shifts at once", async () => {
  const read = async (from: string, to: string) => getVolunteerRoster(f.db, owner, tenant, { from, to });
  await expect(read("2027-01-01", "2028-01-05")).resolves.toMatchObject({ slots: expect.any(Array) });
  expect(() => getVolunteerRoster(f.db, owner, tenant, { from: "2027-01-01", to: "2028-01-06" })).toThrow();
  expect(() => getVolunteerRoster(f.db, owner, tenant, { from: "1900-01-01", to: "2999-12-31" })).toThrow();
});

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
  // Founder decision 22 Dec 2026: only people who assign others see the roster. A member reads their own rows and nothing else.
  await expect(roster(member)).rejects.toMatchObject(missing);
  expect((await asMember(member, sql`select id from volunteer_assignments`)).map(row => row.id)).toEqual([memberAssignment.id]);
  expect(await asMember(member, sql`select id from volunteers`)).toEqual([]);
  expect(await asMember(member, sql`select id from volunteer_roles`)).toEqual([{ id: roleId }]);
  expect(await asMember(third, sql`select id from volunteer_roles`)).toEqual([]);
  expect(await asMember(third, sql`select id from volunteer_slots`)).toEqual([]);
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
  expect(await run(admin, { action: "assign", slotId: second.id, userId: member })).toMatchObject({ warnings: ["unavailable", "double_booked"] });
  await expect(run(admin, { action: "assign", slotId: second.id, userId: otherMember })).rejects.toMatchObject({ status: 409, details: { code: "full" } });
  const race = await slot("Concurrent slot");
  const outcomes = await Promise.allSettled([
    run(admin, { action: "assign", slotId: race.id, userId: member }), run(owner, { action: "assign", slotId: race.id, userId: otherMember }),
  ]);
  expect(outcomes.map(result => result.status).sort()).toEqual(["fulfilled", "rejected"]);
});

const assigned = async (slotId: string | undefined) => (await f.admin.query(
  "select user_id from volunteer_assignments where tenant_id=$1 and slot_id=$2 order by user_id", [tenant, slotId])).rows.map(row => row.user_id);

it("has no self sign-up and no swaps, on the server or in the database", async () => {
  const shift = await slot("Assigned only");
  for (const input of [{ action: "signup", slotId: shift.id }, { action: "swap", slotId: shift.id, replacementUserId: otherMember },
    { action: "accept_swap", requestId: randomUUID() }, { action: "decline_swap", requestId: randomUUID() }]) {
    expect(() => run(member, input)).toThrow();
  }
  for (const action of ["signup", "swap", "accept_swap", "decline_swap"]) {
    const [row] = await asMember(member, sql`select public.volunteer_change(${tenant}::uuid,${action},${shift.id}::uuid,${otherMember},null::uuid,null::timestamptz) as result`);
    expect((row.result as { outcome: string }).outcome).not.toBe("ok");
  }
  expect(await assigned(shift.id)).toEqual([]);
});

it("resolves decline requests, queues data-only reminders and hides archived roles", async () => {
  const shift = await slot("Decline shift");
  await run(admin, { action: "assign", slotId: shift.id, userId: otherMember });
  const dueAt = `${day}T08:00:00Z`;
  for (let i = 0; i < 2; i++) await run(admin, { action: "reminder", slotId: shift.id, dueAt });
  const reminders = await volunteerNotifications(f.db, otherMember, tenant);
  expect(reminders.items?.filter(notice => notice.kind === "volunteer_reminder")).toHaveLength(1);
  const bellReminders = async () => (await ministryFeed(f.db, otherMember, tenant)).items.filter((item) => item.kind === "volunteer_reminder" && item.subject === "Decline shift");
  expect(await bellReminders()).toHaveLength(1);
  const decline = await run(otherMember, { action: "decline", slotId: shift.id });
  // Declined, so the reminder stops showing, waiting for an answer or approved.
  expect(await bellReminders()).toEqual([]);
  await run(owner, { action: "approve", requestId: decline.id });
  expect(await bellReminders()).toEqual([]);
  expect((await roster(admin)).slots.find(row => row.id === shift.id)).toMatchObject({ filled: 0 });
  expect((await volunteerNotifications(f.db, otherMember, tenant)).items).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: "volunteer_changed", slotId: shift.id }),
  ]));
  await run(owner, { action: "role", id: roleId, name: "Welcome team", archived: true });
  expect(await asMember(member, sql`select id from volunteer_roles where id = ${roleId}::uuid`)).toEqual([]);
  expect(await asMember(member, sql`select id from volunteer_slots where role_id = ${roleId}::uuid`)).toEqual([]);
  await expect(f.workerPool.query("select * from volunteer_slots")).rejects.toMatchObject({ code: "42501" });
});

it("calls a shift off: the people are told once, go on seeing it, and nothing else is done to it", async () => {
  const team = (await run(owner, { action: "role", name: "Cancel team" })).id!;
  const shift = await slot("Called off", { roleId: team, needed: 3 }), empty = await slot("Nobody on it", { roleId: team });
  const later = await slot("Same hour", { roleId: team, needed: 2 });
  await run(admin, { action: "assign", slotId: shift.id, userId: member });
  await run(admin, { action: "assign", slotId: shift.id, userId: admin });
  await run(member, { action: "decline", slotId: shift.id });
  await run(admin, { action: "reminder", slotId: shift.id, dueAt: `${day}T07:00:00Z` });
  await expect(run(member, { action: "cancel", slotId: shift.id })).rejects.toMatchObject(missing);
  await run(admin, { action: "cancel", slotId: shift.id, message: "The hall is closed." });
  await run(owner, { action: "cancel", slotId: shift.id, message: "A second press" });
  await run(admin, { action: "cancel", slotId: empty.id });

  const notices = (await volunteerNotifications(f.db, member, tenant)).items!.filter(item => item.slotId === shift.id);
  expect(notices.filter(item => item.kind === "volunteer_cancelled")).toHaveLength(1);
  // Whoever pressed Cancel is not told about their own press, and a reminder sent before stops showing in the bell.
  expect((await volunteerNotifications(f.db, admin, tenant)).items!.filter(item => item.slotId === shift.id && item.kind === "volunteer_cancelled")).toEqual([]);
  const bell = (await ministryFeed(f.db, member, tenant)).items.filter(item => item.subject === "Called off");
  expect(bell.map(item => item.kind).sort()).toEqual(["volunteer_assigned", "volunteer_cancelled"]);

  // The people on it still see it, with the leader's words; an empty one is gone from the schedule.
  expect((await listPersonalServing(f.db, member)).find(row => row.slotId === shift.id)).toMatchObject({ cancelMessage: "The hall is closed.", pending: null });
  expect((await servingMine(f.db, member)).ministries.flatMap(item => item.shifts).find(row => row.slotId === shift.id))
    .toMatchObject({ cancelled: true, cancelMessage: "The hall is closed.", declineRequested: false });
  const staff = await roster(admin);
  expect(staff.slots.find(row => row.id === shift.id)).toMatchObject({ filled: 2, cancelMessage: "The hall is closed." });
  expect(staff.slots.find(row => row.id === empty.id)).toBeUndefined();

  const refused = { status: 409 };
  await expect(run(admin, { action: "assign", slotId: shift.id, userId: otherMember })).rejects.toMatchObject(refused);
  await expect(run(member, { action: "decline", slotId: shift.id })).rejects.toMatchObject(refused);
  await expect(run(admin, { action: "reminder", slotId: shift.id, dueAt: `${day}T06:00:00Z` })).rejects.toMatchObject(refused);
  await expect(slot("Renamed", { id: shift.id, roleId: team })).rejects.toMatchObject(refused);
  for (const action of ["decline", "confirm"] as const) {
    await expect(changeOwnServing(f.db, member, action === "confirm" ? { action, ministryId: tenant, slotId: shift.id, startsAt } : { action, ministryId: tenant, slotId: shift.id }))
      .rejects.toMatchObject(missing);
  }
  // Its hour is free again.
  expect(await run(admin, { action: "assign", slotId: later.id, userId: admin })).toMatchObject({ warnings: [] });
});

it("deletes only a shift nobody answered, and reminds each person once, from staff or the team's leader", async () => {
  const team = (await run(owner, { action: "role", name: "Lead team" })).id!;
  await run(admin, { action: "volunteer", roleId: team, userId: third, startDate: day });
  await f.admin.query("update volunteers set leader = true where tenant_id=$1 and role_id=$2 and user_id=$3", [tenant, team, third]);
  const shift = await slot("Led shift", { roleId: team, needed: 3 }), empty = await slot("Delete me", { roleId: team }), history = await slot("Once held", { roleId: team });
  await run(admin, { action: "assign", slotId: shift.id, userId: otherMember });
  await expect(run(admin, { action: "delete", slotId: shift.id })).rejects.toMatchObject({ status: 409 });
  await run(admin, { action: "delete", slotId: empty.id });
  expect((await f.admin.query("select count(*)::int as n from volunteer_slots where id=$1", [empty.id])).rows[0].n).toBe(0);
  // Someone was taken off it: their notice still points at it, so it is kept out of sight instead.
  const held = await run(admin, { action: "assign", slotId: history.id, userId: member });
  await run(admin, { action: "remove", slotId: history.id, assignmentId: held.id });
  await run(admin, { action: "delete", slotId: history.id });
  expect((await roster(admin)).slots.map(row => row.id)).not.toContain(history.id);

  // Only staff or this team's leader; a member on another shift is neither.
  await expect(run(member, { action: "reminder", slotId: shift.id, dueAt: `${day}T06:00:00Z` })).rejects.toMatchObject(missing);
  expect(await run(third, { action: "reminder", slotId: shift.id, dueAt: `${day}T06:00:00Z` })).toMatchObject({ sent: true });
  expect(await run(admin, { action: "reminder", slotId: shift.id, dueAt: `${day}T07:00:00Z` })).toMatchObject({ sent: false });
  await run(admin, { action: "assign", slotId: shift.id, userId: member });
  expect(await run(admin, { action: "reminder", slotId: shift.id, dueAt: `${day}T08:00:00Z` })).toMatchObject({ sent: true });
  const count = await f.admin.query("select recipient_user_id, count(*)::int as n from crm_notifications where volunteer_slot_id=$1 and kind='volunteer_reminder' group by 1", [shift.id]);
  expect(count.rows.map(row => row.n)).toEqual([1, 1]);
  expect((await servingMine(f.db, third)).ministries.flatMap(item => item.teams).map(item => item.roleId)).toContain(team);
});

it("counts on the Requests tab only what its Pending list can show", async () => {
  const team = (await run(owner, { action: "role", name: "Count team" })).id!;
  const coming = await slot("Still to come", { roleId: team }), gone = await slot("Long past", { roleId: team }), off = await slot("Called off later", { roleId: team });
  const before = (await roster(admin)).pending;
  for (const shift of [coming, gone, off]) {
    await run(admin, { action: "assign", slotId: shift.id, userId: member });
    await run(member, { action: "decline", slotId: shift.id });
  }
  expect((await roster(admin)).pending).toBe(before + 3);
  await f.admin.query("update volunteer_slots set starts_at = starts_at - interval '60 days', ends_at = ends_at - interval '60 days', service_date = service_date - 60 where id = $1", [gone.id]);
  await run(admin, { action: "cancel", slotId: off.id });
  expect((await roster(admin)).pending).toBe(before + 1);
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
  // Seeing is not assigning: a view grant no longer opens the roster.
  await expect(roster(reader)).rejects.toMatchObject(missing);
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
  const beforeRefusal = (await events()).rows.length;
  await expect(run(admin, { action: "approve", requestId: randomUUID() })).rejects.toMatchObject(missing);
  await expect(run(outsider, { action: "remove", slotId, assignmentId })).rejects.toMatchObject(missing);
  expect((await events()).rows).toHaveLength(beforeRefusal);
  await logged(admin, { action: "remove", slotId, assignmentId }, ["assignments", "requestState"]);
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
  // The database keeps one record without an end date; an older duplicate can still be one that ends later.
  await expect(insertRecord(team.id!, member, shift(0), null)).rejects.toMatchObject({ code: "23505" });
  const second = await insertRecord(team.id!, member, shift(0), shift(30));
  await run(admin, { action: "volunteer", id: first, roleId: team.id, userId: member, startDate: shift(-9), endDate: shift(-1) });
  const rows = (await f.admin.query("select id, end_date::text as end from volunteers where tenant_id=$1 and role_id=$2", [tenant, team.id])).rows;
  expect(rows.find((row) => row.id === first)?.end).toBe(shift(-1));
  expect(rows.find((row) => row.id === second)?.end).toBe(shift(-1));
});

it("the roster function itself answers nothing about a ministry the caller is not of", async () => {
  const counts = sql`select public.volunteer_change(${tenant}::uuid, 'counts', null, null, null, null) as result`;
  const answer = async (user: string) => (await callAs<{ result: { outcome: string } }>(f.db, { user, ministry: tenant }, counts))[0].result.outcome;
  expect(await answer(owner)).toBe("ok");
  expect(await answer(outsider)).toBe("missing");
});

it("shows the reminder of someone assigned again after saying no", async () => {
  const team = await run(admin, { action: "role", name: "Synthetic again team" });
  const shift = await slot("Again shift", { roleId: team.id });
  await run(admin, { action: "assign", slotId: shift.id, userId: otherMember });
  const decline = await run(otherMember, { action: "decline", slotId: shift.id });
  await run(owner, { action: "approve", requestId: decline.id });
  await run(admin, { action: "assign", slotId: shift.id, userId: otherMember });
  expect(await run(admin, { action: "reminder", slotId: shift.id, dueAt: `${day}T09:00:00Z` })).toMatchObject({ sent: true });
  expect((await ministryFeed(f.db, otherMember, tenant)).items.filter((item) => item.kind === "volunteer_reminder" && item.subject === "Again shift")).toHaveLength(1);
});

// Two leaders, one form: a save names what it started from.
it("keeps another leader's words about a team, and asks when both changed the same one", async () => {
  const was = { name: "Synthetic two-saves team", description: "", department: null, archived: false };
  const team = await run(admin, { action: "role", name: was.name });
  await run(admin, { action: "role", id: team.id, ...was, description: "Theirs", was });
  await run(admin, { action: "role", id: team.id, ...was, name: "Renamed", was });
  const stored = async () => (await f.admin.query("select name, description from volunteer_roles where id=$1", [team.id])).rows[0];
  expect(await stored()).toEqual({ name: "Renamed", description: "Theirs" });
  await expect(run(admin, { action: "role", id: team.id, ...was, name: "Mine", was })).rejects.toMatchObject({ status: 409, details: { reason: "changed" } });
  expect(await stored()).toEqual({ name: "Renamed", description: "Theirs" });
});

it("keeps another leader's places on a shift, and asks when both changed them", async () => {
  const team = await run(admin, { action: "role", name: "Synthetic two-saves shift team" });
  const made = await slot("Synthetic two-saves shift", { needed: 1, roleId: team.id });
  const was = { roleId: team.id, title: "Synthetic two-saves shift", startsAt, endsAt, needed: 1, open: true };
  const save = (change: object) => run(admin, { action: "slot", id: made.id, ...was, ...change, was });
  await save({ needed: 4 });
  await save({ title: "Renamed shift" });
  const stored = async () => (await f.admin.query("select title, needed from volunteer_slots where id=$1", [made.id])).rows[0];
  expect(await stored()).toEqual({ title: "Renamed shift", needed: 4 });
  await expect(save({ needed: 2 })).rejects.toMatchObject({ status: 409, details: { reason: "changed" } });
  expect(await stored()).toEqual({ title: "Renamed shift", needed: 4 });
});

it("merges places and names: nothing old is written over, and no plain error", async () => {
  const team = await run(admin, { action: "role", name: "Synthetic merge team" });
  const stored = async (id: string | undefined) => (await f.admin.query("select title, needed, to_char(starts_at at time zone 'UTC','HH24:MI') as from, to_char(ends_at at time zone 'UTC','HH24:MI') as to from volunteer_slots where id=$1", [id])).rows[0];
  const made = await slot("Synthetic merge shift", { needed: 1, roleId: team.id });
  const was = { roleId: team.id, title: "Synthetic merge shift", startsAt, endsAt, needed: 1, open: true };
  const save = (change: object) => run(admin, { action: "slot", id: made.id, ...was, ...change, was });
  // Somebody makes it three places and fills two; renaming from the old form is not refused as full.
  await save({ needed: 3 });
  await run(admin, { action: "assign", slotId: made.id, userId: member });
  await run(admin, { action: "assign", slotId: made.id, userId: otherMember });
  await save({ title: "Renamed merge shift" });
  expect(await stored(made.id)).toMatchObject({ title: "Renamed merge shift", needed: 3 });
  // One moves the end earlier, the other the start later: asked, never a shift that ends before it starts.
  await save({ endsAt: `${day}T10:30:00Z` });
  await expect(save({ startsAt: `${day}T11:00:00Z` })).rejects.toMatchObject({ status: 409, details: { reason: "changed" } });
  expect(await stored(made.id)).toMatchObject({ from: "10:00", to: "10:30" });
});

it("keeps another planner's places on a service's shift when this screen did not change them", async () => {
  const [{ id: service }] = (await f.admin.query("insert into services (tenant_id, title, starts_at, created_by) values ($1, 'Synthetic service', $2, $3) returning id", [tenant, startsAt, admin])).rows;
  const team = await run(admin, { action: "role", name: "Synthetic places team" });
  const made = await slot("Synthetic service shift", { needed: 3, roleId: team.id, serviceId: service });
  await run(admin, { action: "places", slotId: made.id, needed: 5, was: { needed: 3 } });
  await run(admin, { action: "places", slotId: made.id, needed: 3, was: { needed: 3 } });
  expect((await f.admin.query("select needed from volunteer_slots where id=$1", [made.id])).rows[0].needed).toBe(5);
});

it("tells the person on a plain shift once when it changes, and nothing new when they are assigned again", async () => {
  const team = (await run(owner, { action: "role", name: "Coffee team" })).id!;
  const shift = await slot("Coffee table", { roleId: team });
  const notices = async () => (await volunteerNotifications(f.db, third, tenant)).items!.filter((notice) => notice.slotId === shift.id);
  await run(admin, { action: "assign", slotId: shift.id, userId: third });
  const asked = await notices();
  const again = await run(admin, { action: "assign", slotId: shift.id, userId: third }).catch((error: { status: number }) => error);
  expect(await assigned(shift.id)).toEqual([third]);
  expect(await notices(), JSON.stringify(again)).toEqual(asked);

  const edit = () => run(admin, { action: "slot", id: shift.id, title: "Coffee table", startsAt: `${day}T12:00:00Z`, endsAt: `${day}T13:00:00Z`, roleId: team, needed: 1, open: true });
  await edit();
  const changed = (await notices()).filter((notice) => notice.kind === "volunteer_changed");
  expect(changed).toHaveLength(1);
  // Saving the same times again is nothing to hear about.
  await edit();
  expect((await notices()).filter((notice) => notice.kind === "volunteer_changed")).toEqual(changed);
});
