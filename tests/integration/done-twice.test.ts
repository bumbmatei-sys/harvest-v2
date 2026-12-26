import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createGivingRecurrence, listGivingRecurrences } from "../../src/server/giving-recurrences";
import { withUser } from "../../src/server/tenancy";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";

let fixture: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true });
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
