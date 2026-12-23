import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";
import { ministryFeed, readMinistryFeed } from "../../src/server/notification-feed";
import { createTask } from "../../src/server/crm-tasks";
import { changeVolunteerRoster } from "../../src/server/volunteer-roster";

vi.mock("server-only", () => ({}));
vi.stubEnv("HARVEST_EVENTS", "synthetic");
let f: Awaited<ReturnType<typeof testDatabase>>, people: Awaited<ReturnType<typeof seedPeople>>, spy: ReturnType<typeof noNetwork>;

beforeAll(async () => {
  spy = noNetwork();
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "nf", "example.invalid");
}, 90_000);
afterAll(async () => { try { expect(spy).not.toHaveBeenCalled(); } finally { spy?.mockRestore(); await f?.close(); } });

it("lists a member's task and roster notices together, newest first, each opening its record, and marks them read", async () => {
  const task = await createTask(f.db, people.owner, people.tenant, { title: "Synthetic call", assigneeUserId: people.member });
  const run = (input: unknown) => changeVolunteerRoster(f.db, people.owner, people.tenant, input);
  const roleId = (await run({ action: "role", name: "Synthetic team" })).id!;
  const day = new Date(Date.now() + 172_800_000).toISOString().slice(0, 10);
  const slotId = (await run({ action: "slot", roleId, title: "Synthetic shift", startsAt: `${day}T10:00:00Z`, endsAt: `${day}T11:00:00Z`, needed: 1 })).id!;
  await run({ action: "assign", slotId, userId: people.member });
  const feed = await ministryFeed(f.db, people.member, people.tenant);
  expect(feed.items.map((item) => [item.source, item.kind, item.subject, item.unread])).toEqual([
    ["roster", "volunteer_assigned", "Synthetic shift", true], ["task", "task_assigned", "Synthetic call", true]]);
  expect(feed.items[1].href).toBe(`/workspaces/${people.tenant}/crm/tasks?assignee=me&status=all&task=${(task as { id: string }).id}`);
  expect(feed.unread).toBe(2);
  // Nobody else sees them, and someone outside the ministry is refused.
  expect((await ministryFeed(f.db, people.owner, people.tenant)).items).toEqual([]);
  await readMinistryFeed(f.db, people.member, people.tenant, { source: "roster", id: feed.items[0].id });
  expect((await ministryFeed(f.db, people.member, people.tenant)).unread).toBe(1);
  await readMinistryFeed(f.db, people.member, people.tenant, { all: true });
  expect((await ministryFeed(f.db, people.member, people.tenant)).unread).toBe(0);
  await expect(ministryFeed(f.db, "nobody", people.tenant)).rejects.toMatchObject({ status: expect.any(Number) });
});
