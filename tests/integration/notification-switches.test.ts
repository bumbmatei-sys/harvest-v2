import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createTask } from "../../src/server/crm-tasks";
import { noticeSwitches, setNoticeSwitch } from "../../src/server/notification-mutes";
import { withUser } from "../../src/server/tenancy";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));

// 0335: a switched-off kind writes no notice; what a person must know has no switch; switches are each person's own.
let f: Awaited<ReturnType<typeof testDatabase>>, people: Awaited<ReturnType<typeof seedPeople>>;
const assigned = async (user: string) => Number((await f.admin.query("select count(*) from crm_notifications where recipient_user_id=$1 and kind='task_assigned'", [user])).rows[0].count);
const assign = (title: string) => createTask(f.db, people.owner, people.tenant, { title, assigneeUserId: people.member });

beforeAll(async () => {
  noNetwork();
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "nksw");
}, 240_000);
afterAll(async () => { vi.restoreAllMocks(); await f?.close(); });

it("a switched-off kind makes no new notice, and on again it does", async () => {
  await assign("First");
  expect(await assigned(people.member)).toBe(1);
  await setNoticeSwitch(f.db, people.member, people.tenant, { kind: "task_assigned", on: false });
  await setNoticeSwitch(f.db, people.member, people.tenant, { kind: "task_assigned", on: false });
  await assign("Second");
  expect(await assigned(people.member)).toBe(1);
  expect((await noticeSwitches(f.db, people.member, people.tenant)).muted).toEqual(["task_assigned"]);
  expect((await noticeSwitches(f.db, people.owner, people.tenant)).muted).toEqual([]);
  await setNoticeSwitch(f.db, people.member, people.tenant, { kind: "task_assigned", on: true });
  await assign("Third");
  expect(await assigned(people.member)).toBe(2);
});

it("refuses what must always be told, someone outside, and writing another person's switch", async () => {
  await expect(setNoticeSwitch(f.db, people.member, people.tenant, { kind: "ownership_transfer", on: false })).rejects.toThrow();
  await expect(setNoticeSwitch(f.db, people.outsider, people.tenant, { kind: "task_assigned", on: false })).rejects.toThrow();
  await expect(f.admin.query("insert into notification_mutes(user_id,tenant_id,kind) values($1,$2,'volunteer_assigned')", [people.member, people.tenant])).rejects.toThrow();
  await expect(withUser(f.db, people.owner, (tx) => tx.execute(sql`insert into notification_mutes(user_id,tenant_id,kind) values(${people.member},${people.tenant}::uuid,'task_assigned')`))).rejects.toThrow();
  await setNoticeSwitch(f.db, people.member, null, { kind: "event_changed", on: false });
  expect((await noticeSwitches(f.db, people.member, null)).muted).toEqual(["event_changed"]);
});
