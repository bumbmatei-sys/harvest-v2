import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createCampaignTask } from "../../src/server/campaign-boards";
import { createCampaign } from "../../src/server/campaigns";
import { saveEvent } from "../../src/server/events";
import { ministryCalendar } from "../../src/server/ministry-calendar";
import { createWorkspace } from "../../src/server/workspaces";

// The desktop Calendar's own read against a real database with RLS: nothing is silently cut at the events list's limit. Synthetic data only.
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string;
const owner = "calendar-owner", day = 86_400_000, from = new Date("2027-03-01T00:00:00Z"), to = new Date("2027-04-12T00:00:00Z");

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  vi.stubEnv("DATABASE_URL", f.appURL);
  await f.db.insert(users).values([{ id: owner, name: owner, email: `${owner}@example.invalid` }]);
  tenant = (await createWorkspace(f.db, owner, "Calendar ministry")).tenantId;
}, 120_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

async function draft(title: string, start: number, end = start + 3_600_000) {
  await saveEvent(f.db, owner, tenant, randomUUID(), { version: 0, title, description: "", timeZone: "UTC", capacity: null, reminderMinutes: null, joinUrl: null,
    startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() });
}

it("reads more than one list of events across the window, keeps one that crosses weeks once, and says when a week is over the limit", async () => {
  for (let n = 0; n < 60; n++) await draft(`First week ${n}`, from.getTime() + day + n * 60_000);
  for (let n = 0; n < 60; n++) await draft(`Third week ${n}`, from.getTime() + 15 * day + n * 60_000);
  await draft("Crosses two weeks", from.getTime() + 5 * day, from.getTime() + 9 * day);
  const read = await ministryCalendar(f.db, owner, tenant, from, to);
  expect(read.truncated).toBe(false);
  expect(read.entries.filter((entry) => entry.kind === "event")).toHaveLength(121);
  expect(read.entries.filter((entry) => entry.title === "Crosses two weeks")).toHaveLength(1);

  for (let n = 0; n < 45; n++) await draft(`Crowded ${n}`, from.getTime() + 16 * day + n * 60_000);
  expect((await ministryCalendar(f.db, owner, tenant, from, to)).truncated).toBe(true);
}, 120_000);

it("reads the events of every week in one transaction, however long the window", async () => {
  const transactions = vi.spyOn(f.db, "transaction");
  const cost = async (end: Date) => { transactions.mockClear(); await ministryCalendar(f.db, owner, tenant, from, end); return transactions.mock.calls.length; };
  const oneWeek = await cost(new Date(from.getTime() + 7 * day)), sixWeeks = await cost(to);
  transactions.mockRestore();
  expect(sixWeeks).toBe(oneWeek);
});

it.each([
  // The same two instants, as each ministry dates them: 02:00 UTC is still the evening before in New York; 12:00 UTC is already the next day in Auckland.
  ["America/New_York", ["2027-03-09", "2027-03-10"], "2027-03-09T12:00:00Z"],
  ["Pacific/Auckland", ["2027-03-10", "2027-03-11"], "2027-03-10T00:00:00Z"],
])("dates a campaign task by the ministry's day in %s", async (zone, dates, within) => {
  // One account owns one ministry.
  const owner = `zone-${zone}`;
  await f.db.insert(users).values([{ id: owner, name: "Zone owner", email: `${zone.replace("/", "-").toLowerCase()}@example.invalid` }]);
  const ministry = (await createWorkspace(f.db, owner, `Zone ${zone}`)).tenantId;
  await f.admin.query("update workspaces set time_zone=$2 where tenant_id=$1", [ministry, zone]);
  const campaign = (await createCampaign(f.db, owner, ministry, { name: "Outreach", type: "conference" }, randomUUID())).id;
  for (const [title, at] of [["Early", "2027-03-10T02:00:00Z"], ["Noon", "2027-03-10T12:00:00Z"]]) {
    await createCampaignTask(f.db, owner, ministry, campaign, { board: "general", title, status: "todo", assigneeId: owner, dueDate: "2027-03-10" });
    await f.admin.query("update crm_tasks set due_at=$3 where tenant_id=$1 and title=$2", [ministry, title, at]);
  }
  const read = await ministryCalendar(f.db, owner, ministry, from, to);
  expect(read.entries.map((entry) => [entry.title, entry.start, entry.allDay])).toEqual([["Early", dates[0], true], ["Noon", dates[1], true]]);
  // The window's own edge is the ministry's day too: a window that is only the first of those days holds that task alone.
  const oneDay = await ministryCalendar(f.db, owner, ministry, new Date(within as string), new Date(within as string));
  expect(oneDay.entries.map((entry) => entry.title)).toEqual(["Early"]);
});
