import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createGivingRecurrence, listGivingRecurrences } from "../../src/server/giving-recurrences";
import { createService, saveService, saveServiceOrder } from "../../src/server/services";
import { withUser } from "../../src/server/tenancy";
import { changeVolunteerRoster } from "../../src/server/volunteer-roster";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";

let fixture: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true, connections: 8 });
  people = await seedPeople(fixture, "twice", "example.invalid");
}, 120_000);
afterAll(async () => { await fixture?.close(); });

const gift = { supporterName: "Synthetic Supporter", amountCents: "1500", currency: "USD", frequency: "monthly", startsOn: "2026-12-01" };
const add = (user: string, data: object, key?: string) => createGivingRecurrence(fixture.db, user, people.tenant, data, key);
const count = async () => (await fixture.admin.query("select count(*)::int as n from giving_recurrences")).rows[0].n as number;

it("answers a repeat of one form with what the first press made, and nothing else", async () => {
  const key = randomUUID(), before = await count();
  const [first, again] = await Promise.all([add(people.owner, gift, key), add(people.owner, gift, key)]);
  expect(again).toEqual(first);
  expect(await add(people.owner, gift, key)).toEqual(first);
  expect(await count()).toBe(before + 1);
  // The same key with other details is refused; a new form, and another person's same key, make their own.
  await expect(add(people.owner, { ...gift, amountCents: "1600" }, key)).rejects.toMatchObject({ status: 409 });
  expect((await add(people.owner, gift, randomUUID())).id).not.toBe(first.id);
  expect((await add(people.admin, gift, key)).id).not.toBe(first.id);
  expect(await count()).toBe(before + 3);
  expect((await listGivingRecurrences(fixture.db, people.owner, people.tenant))).toBeTruthy();
});

// `once` clears old rows through request_repeats_clear.
it("keeps no content, shows nobody else's row, and clears rows after a day", async () => {
  const key = randomUUID();
  await add(people.owner, gift, key);
  const stored = await fixture.admin.query("select * from request_repeats where key = $1", [key]);
  expect(JSON.stringify(stored.rows)).not.toContain("Synthetic Supporter");
  expect(await withUser(fixture.db, people.admin, async (tx) => (await tx.execute(sql`select set_config('app.tenant_id', ${people.tenant}, true), (select count(*)::int from request_repeats where key = ${key}) as n`)).rows[0])).toMatchObject({ n: 0 });
  await fixture.admin.query("update request_repeats set created_at = now() - interval '25 hours'");
  await add(people.owner, gift, randomUUID());
  expect((await fixture.admin.query("select count(*)::int as n from request_repeats")).rows[0].n).toBe(1);
});

it("lets a person with no ministry in scope keep their own key, and never read another's", async () => {
  const key = randomUUID(), claim = sql`insert into request_repeats (tenant_id, user_id, key, kind, fingerprint) values (${people.tenant}, ${people.member}, ${key}, 'community.post', ${"a".repeat(64)})`;
  await withUser(fixture.db, people.member, async (tx) => { await tx.execute(claim); });
  const seen = (user: string) => withUser(fixture.db, user, async (tx) => (await tx.execute(sql`select count(*)::int as n from request_repeats where key = ${key}`)).rows[0]);
  expect(await seen(people.member)).toMatchObject({ n: 1 });
  expect(await seen(people.owner)).toMatchObject({ n: 0 });
  // Nobody writes a row in another person's name.
  await expect(withUser(fixture.db, people.owner, async (tx) => { await tx.execute(claim); })).rejects.toThrow();
});

it("empties a person's keys, those of the last day too, when the account is deleted", async () => {
  const mine = async () => (await fixture.admin.query("select count(*)::int as n from request_repeats where user_id = $1", [people.admin])).rows[0].n as number;
  await add(people.admin, gift, randomUUID());
  expect(await mine()).toBeGreaterThan(0);
  const now = new Date();
  await deleteMyAccount(fixture.db, people.admin, now, { confirm: "DELETE" }, null, now);
  expect(await mine()).toBe(0);
});

it("makes a service, a saved order and a team once for one key, and takes a changed order as another", async () => {
  const count = async (table: string) => (await fixture.admin.query(`select count(*)::int as n from ${table}`)).rows[0].n as number;
  const serviceKey = randomUUID(), service = { title: "Sunday service", startsAt: "2027-01-10T09:00:00.000Z", from: null };
  const make = () => createService(fixture.db, people.owner, people.tenant, service, serviceKey);
  const [first, again] = await Promise.all([make(), make()]);
  expect(again).toEqual(first);
  expect(await count("services")).toBe(1);

  const orderKey = randomUUID(), save = () => saveServiceOrder(fixture.db, people.owner, people.tenant, { name: "Usual", serviceId: first.id }, orderKey);
  expect(await save()).toEqual(await save());
  expect(await count("service_orders")).toBe(1);
  // The same key after the order changed is refused: it is never answered with the order as it was.
  await saveService(fixture.db, people.owner, people.tenant, first.id, { title: service.title, startsAt: service.startsAt, arriveMinutes: 45, version: 1,
    parts: [{ kind: "message", title: "Sermon", minutes: 20, who: "", roleId: null, songKey: null, note: "", noteShared: false, fileId: null }] });
  await expect(save()).rejects.toMatchObject({ status: 409 });

  const teamKey = randomUUID(), team = { action: "role", name: "Welcome", people: [] };
  const add = () => changeVolunteerRoster(fixture.db, people.owner, people.tenant, team, teamKey) as Promise<{ id: string }>;
  expect((await add()).id).toBe((await add()).id);
  expect(await count("volunteer_roles")).toBe(1);
  await expect(changeVolunteerRoster(fixture.db, people.owner, people.tenant, { ...team, name: "Kids" }, teamKey)).rejects.toMatchObject({ status: 409 });
});

it("makes again what was deleted after the first press, and points the key to it", async () => {
  const sql_ = (statement: string, id: string) => fixture.admin.query(statement, [id]);
  const run = async (make: () => Promise<{ id: string }>, remove: (id: string) => Promise<unknown>) => {
    const first = await make();
    await remove(first.id);
    const [again, repeated] = [await make(), await make()];
    expect(again.id).not.toBe(first.id);
    expect(repeated.id).toBe(again.id);
  };
  const serviceKey = randomUUID(), orderKey = randomUUID(), teamKey = randomUUID(), shiftKey = randomUUID();
  const service = { title: "Evening service", startsAt: "2027-02-07T18:00:00.000Z", from: null };
  await run(() => createService(fixture.db, people.owner, people.tenant, service, serviceKey), (id) => sql_("update services set archived_at = now() where id = $1", id));
  const source = await createService(fixture.db, people.owner, people.tenant, { ...service, title: "Source" });
  await run(() => saveServiceOrder(fixture.db, people.owner, people.tenant, { name: "Evening", serviceId: source.id }, orderKey), (id) => sql_("delete from service_orders where id = $1", id));
  const change = (data: unknown, key: string) => changeVolunteerRoster(fixture.db, people.owner, people.tenant, data, key) as Promise<{ id: string }>;
  await run(() => change({ action: "role", name: "Parking", people: [] }, teamKey), (id) => sql_("update volunteer_roles set archived = true where id = $1", id));
  const role = await change({ action: "role", name: "Coffee", people: [] }, randomUUID());
  await run(() => change({ action: "slot", roleId: role.id, title: "Set up", startsAt: "2027-02-07T17:00:00.000Z", endsAt: "2027-02-07T19:00:00.000Z", needed: 2 }, shiftKey), (id) => sql_("update volunteer_slots set cancelled_at = now() where id = $1", id));
});
