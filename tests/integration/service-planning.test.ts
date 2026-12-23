import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { partTimes } from "../../src/lib/service-order";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { createService, deleteService, getService, listServices, saveService, saveServiceOrder } from "../../src/server/services";
import { changeVolunteerRoster } from "../../src/server/volunteer-roster";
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

it("still names a team that was archived on the part that has it", async () => {
  const [role] = (await f.admin.query("insert into volunteer_roles (tenant_id, name) values ($1, 'Choir') returning id", [people.tenant])).rows;
  const { id } = await createService(f.db, people.owner, people.tenant, { title: "With choir", startsAt: "2027-03-07T09:00:00.000Z", from: null });
  await saveService(f.db, people.owner, people.tenant, id, { version: 1, title: "With choir", startsAt: "2027-03-07T09:00:00.000Z", arriveMinutes: 45,
    parts: [{ kind: "song", title: "Anthem", minutes: 5, who: "", roleId: role.id, songKey: null, note: "", noteShared: false }] });
  await f.admin.query("update volunteer_roles set archived = true where id = $1", [role.id]);
  expect((await getService(f.db, people.owner, people.tenant, id)).roles).toContainEqual({ id: role.id, name: "Choir", archived: true });
});
