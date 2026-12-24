import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { partTimes } from "../../src/lib/service-order";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { createService, deleteService, shareService, getService, listServices, saveService, saveServiceOrder } from "../../src/server/services";
import { changeVolunteerRoster, getVolunteerRoster } from "../../src/server/volunteer-roster";
import { changeMemberAccess } from "../../src/server/access";
import { putMember } from "../../src/server/workspaces";
import { changeOwnServing, serviceForVolunteer, servingMine } from "../../src/server/serving";
import { exportMyData } from "../../src/server/your-data";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));

// 0339 (U03-15): services, their order and saved orders, planned by owners and admins only; they outlive their maker's account.
let f: Awaited<ReturnType<typeof testDatabase>>, people: Awaited<ReturnType<typeof seedPeople>>, role: string;
const start = () => new Date(Date.now() + 3 * 86_400_000).toISOString();
const song = (title: string, minutes: number) => ({ kind: "song" as const, title, minutes, who: "Worship team", roleId: role, songKey: "G", note: "", noteShared: false });

beforeAll(async () => {
  noNetwork();
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "svcp");
  role = (await changeVolunteerRoster(f.db, people.owner, people.tenant, { action: "role", name: "Worship", description: "" }) as { id: string }).id;
}, 240_000);
afterAll(async () => { vi.restoreAllMocks(); await f?.close(); });

it("works times out from the start and the minutes", () => {
  const { starts, ends } = partTimes("2026-12-27T10:00:00Z", [{ minutes: 5 }, { minutes: 6 }, { minutes: 35 }]);
  expect(starts.map((at) => at.toISOString().slice(11, 16))).toEqual(["10:00", "10:05", "10:11"]);
  expect(ends.toISOString().slice(11, 16)).toBe("10:46");
});

it("saves a whole order from the version seen, and starts new ones from a saved order or the last service", async () => {
  const { id } = await createService(f.db, people.owner, people.tenant, { title: "Sunday service", startsAt: start(), from: null });
  const fields = { title: "Sunday service", startsAt: start(), arriveMinutes: 45 };
  expect(await saveService(f.db, people.owner, people.tenant, id, { ...fields, version: 1, parts: [song("How great thou art", 6), song("Amazing grace", 5)] })).toEqual({ version: 2 });
  await expect(saveService(f.db, people.owner, people.tenant, id, { ...fields, version: 1, parts: [] })).rejects.toMatchObject({ status: 409 });
  await expect(saveService(f.db, people.owner, people.tenant, id, { ...fields, version: 2, parts: [{ ...song("Other", 5), roleId: "00000000-0000-4000-8000-000000000001" }] })).rejects.toMatchObject({ status: 404 });
  const order = await saveServiceOrder(f.db, people.owner, people.tenant, { name: "Our usual Sunday", serviceId: id });
  for (const from of [{ orderId: order.id }, { serviceId: id }]) {
    const next = await createService(f.db, people.owner, people.tenant, { title: "Next Sunday", startsAt: start(), from });
    expect((await getService(f.db, people.owner, people.tenant, next.id)).service.parts.map((part) => part.title)).toEqual(["How great thou art", "Amazing grace"]);
  }
  const list = await listServices(f.db, people.owner, people.tenant);
  expect(list.coming.find((item) => item.id === id)).toMatchObject({ parts: 2, minutes: 11 });
  expect(list.orders).toEqual([{ id: order.id, name: "Our usual Sunday", parts: 2, minutes: 11 }]);
});

it("is closed to members and people outside the ministry", async () => {
  const { id } = await createService(f.db, people.owner, people.tenant, { title: "Closed", startsAt: start(), from: null });
  for (const user of [people.member, people.outsider]) {
    await expect(listServices(f.db, user, people.tenant)).rejects.toMatchObject({ status: 403 });
    await expect(getService(f.db, user, people.tenant, id)).rejects.toMatchObject({ status: 403 });
    await expect(deleteService(f.db, user, people.tenant, id)).rejects.toMatchObject({ status: 403 });
  }
});

it("keeps a service and a saved order when their maker's account goes, without the id", async () => {
  const leaver = people.admin;
  const { id } = await createService(f.db, leaver, people.tenant, { title: "Made by a leaver", startsAt: start(), from: null });
  const order = await saveServiceOrder(f.db, leaver, people.tenant, { name: "Leaver's order", serviceId: id });
  const mine = JSON.stringify(await exportMyData(f.db, { signedGet: async () => "" } as never, leaver));
  expect(mine).toContain("Made by a leaver");
  expect(mine).toContain("Leaver's order");
  await deleteMyAccount(f.db, leaver, new Date(), { confirm: "DELETE" }, null);
  const rows = await f.admin.query("select created_by from services where id=$1 union all select created_by from service_orders where id=$2", [id, order.id]);
  expect(rows.rows).toEqual([{ created_by: null }, { created_by: null }]);
});

it("keeps a service's shifts with it: they move with its time, tell the person, and hold the service back from deleting", async () => {
  const { id } = await createService(f.db, people.owner, people.tenant, { title: "Team service", startsAt: "2027-02-07T09:00:00.000Z", from: null });
  const role = await changeVolunteerRoster(f.db, people.owner, people.tenant, { action: "role", name: "Greeters" }) as { id: string };
  await changeVolunteerRoster(f.db, people.owner, people.tenant, { action: "volunteer", roleId: role.id, userId: people.member, startDate: "2026-12-01" });
  const slot = await changeVolunteerRoster(f.db, people.owner, people.tenant, { action: "slot", roleId: role.id, serviceId: id, title: "Team service", startsAt: "2027-02-07T08:15:00.000Z", endsAt: "2027-02-07T09:15:00.000Z", needed: 2 }) as { id: string };
  await changeVolunteerRoster(f.db, people.owner, people.tenant, { action: "assign", slotId: slot.id, userId: people.member });
  const told = async () => Number((await f.admin.query("select count(*) from crm_notifications where recipient_user_id=$1 and kind='volunteer_changed' and volunteer_slot_id=$2", [people.member, slot.id])).rows[0].count);
  const before = await told();
  const save = (version: number, startsAt: string) => saveService(f.db, people.owner, people.tenant, id, { version, title: "Team service", startsAt, arriveMinutes: 45, parts: [] });
  await save(1, "2027-02-07T09:00:00.000Z");
  expect(await told()).toBe(before);
  await save(2, "2027-02-14T10:00:00.000Z");
  expect((await f.admin.query("select starts_at, service_date::text from volunteer_slots where id=$1", [slot.id])).rows[0]).toEqual({ starts_at: new Date("2027-02-14T09:15:00.000Z"), service_date: "2027-02-14" });
  expect(await told()).toBe(before + 1);

  await expect(deleteService(f.db, people.owner, people.tenant, id)).rejects.toMatchObject({ status: 409 });
  const { rows: [assignment] } = await f.admin.query("select id from volunteer_assignments where slot_id=$1", [slot.id]);
  await changeVolunteerRoster(f.db, people.owner, people.tenant, { action: "remove", slotId: slot.id, assignmentId: assignment.id });
  await deleteService(f.db, people.owner, people.tenant, id);
  await expect(getService(f.db, people.owner, people.tenant, id)).rejects.toMatchObject({ status: 404 });
  // Its empty shift leaves the schedule with it.
  const roster = await getVolunteerRoster(f.db, people.owner, people.tenant, { from: "2027-02-01", to: "2027-02-28" });
  expect(roster.slots.map((item) => item.id)).not.toContain(slot.id);
  // A shift belongs to an event or a service of this ministry, never one that is gone.
  await expect(changeVolunteerRoster(f.db, people.owner, people.tenant, { action: "slot", roleId: role.id, serviceId: id, title: "Late", startsAt: "2027-02-14T09:00:00.000Z", endsAt: "2027-02-14T10:00:00.000Z", needed: 1 })).rejects.toMatchObject({ status: 404 });
});

it("still names a team that was archived on the part that has it", async () => {
  const [role] = (await f.admin.query("insert into volunteer_roles (tenant_id, name) values ($1, 'Choir') returning id", [people.tenant])).rows;
  const { id } = await createService(f.db, people.owner, people.tenant, { title: "With choir", startsAt: "2027-03-07T09:00:00.000Z", from: null });
  await saveService(f.db, people.owner, people.tenant, id, { version: 1, title: "With choir", startsAt: "2027-03-07T09:00:00.000Z", arriveMinutes: 45,
    parts: [{ kind: "song", title: "Anthem", minutes: 5, who: "", roleId: role.id, songKey: null, note: "", noteShared: false }] });
  await f.admin.query("update volunteer_roles set archived = true where id = $1", [role.id]);
  expect((await getService(f.db, people.owner, people.tenant, id)).roles).toContainEqual({ id: role.id, name: "Choir", archived: true });
});

it("shows the team only what was shared, asks again when the time moves, and nothing to anyone else", async () => {
  const start = "2027-04-04T09:00:00.000Z";
  const { id } = await createService(f.db, people.owner, people.tenant, { title: "Easter", startsAt: start, from: null });
  const role = await changeVolunteerRoster(f.db, people.owner, people.tenant, { action: "role", name: "Readers" }) as { id: string };
  await changeVolunteerRoster(f.db, people.owner, people.tenant, { action: "volunteer", roleId: role.id, userId: people.member, startDate: "2026-12-01" });
  const slot = await changeVolunteerRoster(f.db, people.owner, people.tenant, { action: "slot", roleId: role.id, serviceId: id, title: "Easter", startsAt: "2027-04-04T08:15:00.000Z", endsAt: "2027-04-04T10:00:00.000Z", needed: 3 }) as { id: string };
  await changeVolunteerRoster(f.db, people.owner, people.tenant, { action: "assign", slotId: slot.id, userId: people.member });
  const [contact] = (await f.admin.query("insert into contacts (tenant_id, name) values ($1, 'Quiet Person') returning id", [people.tenant])).rows;
  await changeVolunteerRoster(f.db, people.owner, people.tenant, { action: "volunteer", roleId: role.id, contactId: contact.id, startDate: "2026-12-01" });
  const [record] = (await f.admin.query("select id from volunteers where contact_id=$1", [contact.id])).rows;
  await changeVolunteerRoster(f.db, people.owner, people.tenant, { action: "assign", slotId: slot.id, volunteerId: record.id });
  const fields = { title: "Easter", startsAt: start, arriveMinutes: 45 };
  const part = (title: string, note: string, noteShared: boolean) => ({ ...song(title, 5), roleId: role.id, note, noteShared });
  await saveService(f.db, people.owner, people.tenant, id, { ...fields, version: 1, parts: [part("Shared", "Leaders only", false), part("Also", "For the team", true)] });
  const mine = () => serviceForVolunteer(f.db, people.member, people.tenant, id);
  await expect(mine()).rejects.toMatchObject({ status: 404 });
  await expect(shareService(f.db, people.owner, people.tenant, id, { version: 1 })).rejects.toMatchObject({ status: 409 });
  await expect(shareService(f.db, people.member, people.tenant, id, { version: 2 })).rejects.toMatchObject({ status: 403 });
  expect(await shareService(f.db, people.owner, people.tenant, id, { version: 2 })).toEqual({ notified: 1, others: [] });
  await saveService(f.db, people.owner, people.tenant, id, { ...fields, version: 2, parts: [part("A draft", "", false)] });
  const seen = await mine();
  expect(seen.parts.map((item) => [item.title, item.note, item.mine])).toEqual([["Shared", "", true], ["Also", "For the team", true]]);
  // Only the others are listed: here the one without an account, counted and never named. Their own shift is theirs to answer.
  expect(seen.teams).toEqual([{ team: "Readers", mine: true, names: [], count: 1 }]);
  expect(seen.shifts).toEqual([{ slotId: slot.id, confirmed: false, timeChanged: false, newDate: false, declineRequested: false }]);
  expect(JSON.stringify(seen)).not.toContain("Quiet Person");
  expect((await getService(f.db, people.owner, people.tenant, id)).members).toEqual([people.member]);
  for (const other of [people.viewer, people.outsider]) await expect(serviceForVolunteer(f.db, other, people.tenant, id)).rejects.toMatchObject({ status: 404 });

  const shift = async () => (await servingMine(f.db, people.member)).ministries.flatMap((item) => item.shifts).find((item) => item.slotId === slot.id)!;
  expect([(await shift()).serviceId, (await shift()).confirmed]).toEqual([id, false]);
  await changeOwnServing(f.db, people.member, { action: "confirm", ministryId: people.tenant, slotId: slot.id });
  expect((await shift()).confirmed).toBe(true);
  // Shared once, so a new time is a draft until it is shared again: the shift and the person hear nothing yet.
  const told = async () => Number((await f.admin.query("select count(*) from crm_notifications where recipient_user_id=$1 and volunteer_slot_id=$2", [people.member, slot.id])).rows[0].count);
  let before = await told();
  await saveService(f.db, people.owner, people.tenant, id, { ...fields, version: 3, startsAt: "2027-04-04T11:00:00.000Z", parts: [] });
  expect([(await shift()).confirmed, (await shift()).startsAt, await told()]).toEqual([true, expect.anything(), before]);
  // "One more place" leaves the name and time alone.
  const stored = async () => (await f.admin.query("select title, starts_at, needed from volunteer_slots where id=$1", [slot.id])).rows[0];
  const was = await stored();
  await changeVolunteerRoster(f.db, people.owner, people.tenant, { action: "places", slotId: slot.id, needed: 4 });
  expect(await stored()).toEqual({ ...was, needed: 4 });
  // The same day: the answer stands and says the time changed. One notice, and sharing the same version again tells nobody.
  expect(await shareService(f.db, people.owner, people.tenant, id, { version: 4 })).toEqual({ notified: 1, others: [] });
  expect([(await shift()).confirmed, (await shift()).timeChanged, (await shift()).newDate, await told()]).toEqual([true, true, false, before + 1]);
  expect(await shareService(f.db, people.owner, people.tenant, id, { version: 4 })).toEqual({ notified: 0, others: [] });
  expect(await told()).toBe(before + 1);
  // Another day: asked again.
  before = await told();
  await saveService(f.db, people.owner, people.tenant, id, { ...fields, version: 4, startsAt: "2027-04-03T11:00:00.000Z", parts: [] });
  await shareService(f.db, people.owner, people.tenant, id, { version: 5 });
  expect([(await shift()).confirmed, (await shift()).timeChanged, (await shift()).newDate, await told()]).toEqual([false, false, true, before + 1]);
  await changeOwnServing(f.db, people.member, { action: "confirm", ministryId: people.tenant, slotId: slot.id });
  await changeOwnServing(f.db, people.member, { action: "decline", ministryId: people.tenant, slotId: slot.id });
  expect([(await shift()).confirmed, (await shift()).declineRequested]).toEqual([false, true]);
  await expect(changeOwnServing(f.db, people.outsider, { action: "confirm", ministryId: people.tenant, slotId: slot.id })).rejects.toMatchObject({ status: 404 });
  // Taken off the team: nothing of the service is theirs any more.
  const { rows: [assignment] } = await f.admin.query("select id from volunteer_assignments where slot_id=$1 and user_id=$2", [slot.id, people.member]);
  await changeVolunteerRoster(f.db, people.owner, people.tenant, { action: "remove", slotId: slot.id, assignmentId: assignment.id });
  await expect(mine()).rejects.toMatchObject({ status: 404 });
});

it("opens planning to a collaborator who manages Volunteers, and to nobody who only views them", async () => {
  const start = "2027-05-02T09:00:00.000Z";
  await putMember(f.db, people.owner, people.tenant, `${people.outsider}@example.test`, "viewer");
  const grant = (level: "view" | "manage") => changeMemberAccess(f.db, people.owner, people.tenant, { userId: people.outsider, role: "collaborator", grants: { volunteers: level } });
  const planner = people.outsider;
  await grant("manage");
  const team = await changeVolunteerRoster(f.db, planner, people.tenant, { action: "role", name: "Sound" }) as { id: string };
  await changeVolunteerRoster(f.db, planner, people.tenant, { action: "volunteer", roleId: team.id, userId: people.member, startDate: "2026-12-01" });
  const { id } = await createService(f.db, planner, people.tenant, { title: "Planned", startsAt: start, from: null });
  await saveService(f.db, planner, people.tenant, id, { version: 1, title: "Planned", startsAt: start, arriveMinutes: 45, parts: [{ ...song("Opening", 5), roleId: team.id }] });
  const slot = await changeVolunteerRoster(f.db, planner, people.tenant, { action: "slot", roleId: team.id, serviceId: id, title: "Planned", startsAt: "2027-05-02T08:15:00.000Z", endsAt: "2027-05-02T09:15:00.000Z", needed: 2 }) as { id: string };
  await changeVolunteerRoster(f.db, planner, people.tenant, { action: "assign", slotId: slot.id, userId: people.member });
  await saveService(f.db, planner, people.tenant, id, { version: 2, title: "Planned", startsAt: "2027-05-09T09:00:00.000Z", arriveMinutes: 45, parts: [] });
  expect((await f.admin.query("select service_date::text from volunteer_slots where id=$1", [slot.id])).rows).toEqual([{ service_date: "2027-05-09" }]);
  expect(await shareService(f.db, planner, people.tenant, id, { version: 3 })).toEqual({ notified: 1, others: [] });
  await expect(deleteService(f.db, planner, people.tenant, id)).rejects.toMatchObject({ status: 409 });
  await saveServiceOrder(f.db, planner, people.tenant, { name: "Planner's order", serviceId: id });
  await grant("view");
  for (const refused of [() => listServices(f.db, planner, people.tenant), () => getService(f.db, planner, people.tenant, id), () => deleteService(f.db, planner, people.tenant, id),
    () => createService(f.db, planner, people.tenant, { title: "No", startsAt: start, from: null }), () => shareService(f.db, planner, people.tenant, id, { version: 3 })]) await expect(refused()).rejects.toMatchObject({ status: 403 });
});
