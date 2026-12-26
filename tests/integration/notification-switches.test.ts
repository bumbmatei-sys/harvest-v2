import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createTask } from "../../src/server/crm-tasks";
import { lockedNoticeKinds, mutableNoticeKinds } from "../../src/lib/notice-kinds";
import { updateNotificationAreaPreferences } from "../../src/server/notification-area-preferences";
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

it("the screen's list of what is always told is the database's, and none of it has a switch", async () => {
  for (const kind of lockedNoticeKinds) expect((await f.admin.query("select notification_kind_locked($1) as locked", [kind])).rows[0].locked, kind).toBe(true);
  for (const kind of mutableNoticeKinds) expect((await f.admin.query("select notification_kind_locked($1) as locked", [kind])).rows[0].locked, kind).toBe(false);
});

it("a switched-off area still tells what must always be told", async () => {
  await updateNotificationAreaPreferences(f.db, people.member, people.tenant, { volunteers: false, ministryAdministration: false, social: false, taskAssignments: false, communities: false });
  // The area gate itself, asked for each kind without the other notice guards: every row but the locked ones is dropped.
  await f.admin.query("create table gate_probe (tenant_id uuid, recipient_user_id text, recipient_id text, kind text)");
  const kept = async (area: "crm" | "social" | "communities", kind: string) => {
    await f.admin.query("drop trigger if exists gate on gate_probe");
    await f.admin.query(`create trigger gate before insert on gate_probe for each row execute function public.notification_area_gate('${area === "communities" ? "recipient_id" : "recipient_user_id"}','${area}')`);
    return (await f.admin.query("insert into gate_probe values($1,$2,$2,$3) returning kind", [people.tenant, people.member, kind])).rowCount === 1;
  };
  for (const kind of ["volunteer_assigned", "volunteer_changed", "volunteer_swap_requested", "ownership_transfer"]) expect(await kept("crm", kind), kind).toBe(true);
  for (const kind of ["approved", "rejected"]) expect(await kept("social", kind), kind).toBe(true);
  for (const kind of ["task_assigned", "volunteer_reminder", "serving_accepted"]) expect(await kept("crm", kind), kind).toBe(false);
  expect(await kept("social", "requested")).toBe(false);
  for (const kind of ["warning", "appeal_decision", "application"]) expect(await kept("communities", kind), kind).toBe(true);
  for (const kind of ["reply", "like"]) expect(await kept("communities", kind), kind).toBe(false);
  await f.admin.query("drop table gate_probe");
  expect((await noticeSwitches(f.db, people.member, people.tenant)).off).toEqual(expect.arrayContaining(["task_assigned", "volunteer_reminder", "social_requested"]));
  await updateNotificationAreaPreferences(f.db, people.member, people.tenant, { volunteers: true, ministryAdministration: true, social: true, taskAssignments: true, communities: true });
  expect((await noticeSwitches(f.db, people.member, people.tenant)).off).toEqual([]);
});

it("shows a collaborator the switches of the areas they were given, not a viewer's", async () => {
  await f.admin.query("update workspace_members set role_id='collaborator' where tenant_id=$1 and user_id=$2", [people.tenant, people.viewer]);
  await f.admin.query("insert into workspace_member_access(tenant_id,user_id,area,level,granted_by) values($1,$2,'volunteers','manage',$3)", [people.tenant, people.viewer, people.owner]);
  const { groups } = await noticeSwitches(f.db, people.viewer, people.tenant);
  expect(groups.find((group) => group.id === "volunteers")?.rows.map((row) => row.kind)).toEqual(expect.arrayContaining(["serving_accepted", "serving_declined", "serving_unavailable"]));
  expect(groups.map((group) => group.id)).not.toContain("documents");
});
