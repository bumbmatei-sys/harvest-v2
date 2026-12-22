import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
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
