import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { parseEventSearch, searchPublicEvents } from "../../src/server/discover/events";
import { testDatabase } from "../database";
import { fakeEventInsert, fakeSearchSql } from "../helpers/fake-public-event-search";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

beforeAll(async () => { vi.stubEnv("HARVEST_COMMUNITIES", "enabled"); f = await testDatabase({ migrationOwner: true }); }, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

it("offers no events while the database has no search", async () => {
  await expect(searchPublicEvents(f.db, parseEventSearch({}))).resolves.toBeNull();
});

it("passes the words, window and page on, and says where the next page starts", async () => {
  await f.admin.query(fakeSearchSql);
  const add = (title: string, days: number) => f.admin.query(fakeEventInsert, [randomUUID(), title, at(days), at(days + 0.1), false, "Hall", "Grace", "grace", title.toLowerCase().replaceAll(" ", "-")]);
  await add("Picnic soon", 1); await add("Picnic later", 20); await add("Choir far off", 60);
  const titles = async (params: Record<string, string>, limit?: number) => (await searchPublicEvents(f.db, parseEventSearch(params), limit))!.items.map((item) => item.title);
  await expect(titles({})).resolves.toEqual(["Picnic soon", "Picnic later", "Choir far off"]);
  await expect(titles({ when: "week" })).resolves.toEqual(["Picnic soon"]);
  await expect(titles({ when: "month" })).resolves.toEqual(["Picnic soon", "Picnic later"]);
  await expect(titles({ q: "choir" })).resolves.toEqual(["Choir far off"]);
  const first = (await searchPublicEvents(f.db, parseEventSearch({}), 2))!;
  expect(first.items.map((item) => item.title)).toEqual(["Picnic soon", "Picnic later"]);
  await expect(titles({ after: first.next! }, 2)).resolves.toEqual(["Choir far off"]);
  expect(parseEventSearch({ when: "ever", after: "nonsense" })).toEqual({ q: undefined, when: "upcoming", after: undefined });
});
