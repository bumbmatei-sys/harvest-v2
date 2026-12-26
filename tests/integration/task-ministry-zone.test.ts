import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
vi.mock("server-only", () => ({}));
import { users } from "../../src/db/schema";
import { createWorkspace, updateWorkspaceTimeZone } from "../../src/server/workspaces";
import { createCampaign } from "../../src/server/campaigns";
import { createCampaignMilestone, createCampaignTask, getCampaignBoards } from "../../src/server/campaign-boards";
import { getCampaignOverview } from "../../src/server/campaign-overview";
import { ministryHomeOverview } from "../../src/server/home-overview";
import { zonedIsoDate } from "../../src/lib/time-zone";
import { createTask, getTask, listTaskCalendar, listTasks } from "../../src/server/crm-tasks";
import { taskCalendarQuery, taskQuery, instantToZoned } from "../../src/lib/crm-tasks";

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
    // A fixed clock, so the day cannot turn over between writing the two tasks and reading them.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-15T00:00:00Z"));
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
    // Home and the Calendar file the same two tasks under the same day.
    const home = await ministryHomeOverview(fixture.db, me, tenant);
    expect(home.focus?.filter((row) => row.kind === "task").map((row) => [row.title, row.overdue])).toEqual([["Early", true], ["Late", false]]);
    const calendar = await listTaskCalendar(fixture.db, me, tenant, taskCalendarQuery.parse({ from: today, to: today }));
    expect(calendar.tasks.map((task) => task.title)).toEqual(["Early", "Late"]);
  });
  afterEach(() => { vi.useRealTimers(); });
});

describe("campaign board dates are whole days of the ministry's", () => {
  it("reads tasks and milestones back as the same day, counts overdue by the due time, and keeps the day when the zone changes", async () => {
    const zone = "America/New_York", tenant = tenants[zone], me = owner(zone);
    const campaign = (await createCampaign(fixture.db, me, tenant, { name: "Synthetic outreach", type: "local_outreach" }, `zone-${tenant}`)).id;
    const today = zonedIsoDate(new Date(), zone);
    await createCampaignTask(fixture.db, me, tenant, campaign, { board: "general", title: "Book the hall", dueDate: today });
    const view = await createCampaignMilestone(fixture.db, me, tenant, campaign, { board: "general", title: "Launch", dueDate: "2027-12-30" });
    expect(view.boards[0].tasks[0].dueDate).toBe(today);
    expect(view.milestones[0].dueDate).toBe("2027-12-30");
    // Due at the end of today in New York, so not overdue yet, whatever the UTC date is.
    expect((await getCampaignOverview(fixture.db, me, tenant, campaign)).work.tasks.overdue).toBe(0);
    for (const next of ["UTC", "Europe/Berlin"]) {
      await updateWorkspaceTimeZone(fixture.db, me, tenant, { timeZone: next });
      const moved = await getCampaignBoards(fixture.db, me, tenant, campaign);
      expect(moved.milestones[0].dueDate, next).toBe("2027-12-30");
      expect(moved.boards[0].tasks[0].dueDate, next).toBe(today);
    }
    await updateWorkspaceTimeZone(fixture.db, me, tenant, { timeZone: zone });
  });
});
