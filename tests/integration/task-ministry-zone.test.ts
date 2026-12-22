import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createTask, getTask, listTasks } from "../../src/server/crm-tasks";
import { taskQuery, instantToZoned } from "../../src/lib/crm-tasks";

// Tasks are saved, filtered and read in the ministry's own time zone (the one Home uses). Synthetic data only.
let fixture: Awaited<ReturnType<typeof testDatabase>>;
const zones = ["America/New_York", "Pacific/Auckland"] as const;
const tenants: Record<string, string> = {};
const owner = (zone: string) => `owner-${zone.split("/")[1]}`;

beforeAll(async () => {
  fixture = await testDatabase();
  // One ministry per account, so each zone has its own owner.
  for (const zone of zones) {
    await fixture.db.insert(users).values({ id: owner(zone), name: "Zone Owner", email: `${owner(zone).replaceAll("/", "-")}@example.test` });
    tenants[zone] = (await createWorkspace(fixture.db, owner(zone), `Zone ${zone}`, null, zone)).tenantId;
  }
}, 120_000);
afterAll(async () => { await fixture.close(); });

describe("tasks in the ministry's time zone", () => {
  it.each(zones)("%s: a wall-clock due time is saved there and filed under that day", async (zone) => {
    const tenant = tenants[zone], me = owner(zone);
    const today = instantToZoned(new Date(), zone).slice(0, 10);
    const late = `${today}T23:59`, early = `${today}T00:00`;
    const lateTask = await createTask(fixture.db, me, tenant, { title: "Late", dueAt: late, assigneeUserId: me });
    await createTask(fixture.db, me, tenant, { title: "Early", dueAt: early, assigneeUserId: me });
    const saved = await getTask(fixture.db, me, tenant, lateTask.id);
    expect(instantToZoned(saved.dueAt!, zone)).toBe(late);
    // Midnight this morning is overdue; 11:59 PM tonight is today.
    const titles = async (due: "today" | "overdue" | "upcoming") => (await listTasks(fixture.db, me, tenant, taskQuery.parse({ due }))).tasks.map((task) => task.title);
    expect(await titles("today")).toEqual(["Late"]);
    expect(await titles("overdue")).toEqual(["Early"]);
    expect(await titles("upcoming")).toEqual([]);
  });
});
