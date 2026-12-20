import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { createTask, updateTask } from "../../src/server/crm-tasks";
import { createTaskProject } from "../../src/server/task-projects";
import { getHomeLayout, saveHomeFavorites } from "../../src/server/home-layout";
import { ministryHomeBody, myFollowUpCount, upcomingEventCount } from "../../src/server/home-body";

// UI rework R2: the ministry Home body's own reads. Each answers null for a member who may not read that module, and the project progress comes
// from the real done and open task counts. Synthetic data and the disposable test database only.
let f: Awaited<ReturnType<typeof testDatabase>>;
vi.mock("server-only", () => ({}));
const tenant = randomUUID(), owner = "r2-owner", guest = "r2-guest";

beforeAll(async () => {
  f = await testDatabase();
  for (const id of [owner, guest]) await f.admin.query("insert into users (id, name, email) values ($1, $2, $3)", [id, `Synthetic ${id}`, `${id}@example.invalid`]);
  await f.admin.query("insert into workspaces (tenant_id, name, created_by) values ($1, 'Home ministry', $2)", [tenant, owner]);
  await f.admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1, $2, 'owner'), ($1, $3, 'guest')", [tenant, owner, guest]);
}, 180_000);
afterAll(async () => { await f?.close(); });

describe("ministry Home saves", () => {
  it("keeps pins and folded groups apart, per person", async () => {
    await saveHomeFavorites(f.db, owner, tenant, { favorites: ["people", "giving"] });
    await saveHomeFavorites(f.db, owner, tenant, { collapsedGroups: ["myWork", "pinned"] });
    expect(await getHomeLayout(f.db, owner, tenant)).toMatchObject({ favorites: ["people", "giving"], collapsedGroups: ["myWork", "pinned"] });
    await saveHomeFavorites(f.db, owner, tenant, { favorites: [] });
    expect(await getHomeLayout(f.db, owner, tenant)).toMatchObject({ favorites: [], collapsedGroups: ["myWork", "pinned"] });
    expect(await getHomeLayout(f.db, guest, tenant)).toMatchObject({ favorites: null, collapsedGroups: [] });
  });
});

describe("ministry Home body reads", () => {
  it("counts every upcoming published event, not just the five a chart lists", async () => {
    const day = 86_400_000, at = (n: number) => new Date(Date.now() + n * day).toISOString();
    for (let n = 1; n <= 7; n++) await f.admin.query("insert into events (tenant_id, id, title, time_zone, starts_at, ends_at, status, published_at) values ($1, $2, $3, 'UTC', $4, $5, 'published', now())",
      [tenant, randomUUID(), `Synthetic event ${n}`, at(n), at(n + 0.1)]);
    await f.admin.query("insert into events (tenant_id, id, title, time_zone, starts_at, ends_at, status) values ($1, $2, 'Synthetic draft', 'UTC', $3, $4, 'draft')", [tenant, randomUUID(), at(2), at(2.1)]);
    await f.admin.query("insert into events (tenant_id, id, title, time_zone, starts_at, ends_at, status, published_at) values ($1, $2, 'Synthetic past', 'UTC', $3, $4, 'published', now())", [tenant, randomUUID(), at(-3), at(-2.9)]);
    expect(await upcomingEventCount(f.db, owner, tenant)).toBe(7);
    expect(await upcomingEventCount(f.db, guest, tenant).catch(() => null)).toBeNull();
  });
  it("counts a project's open and done tasks for its progress", async () => {
    const project = await createTaskProject(f.db, owner, tenant, { name: "Easter outreach" });
    await createTask(f.db, owner, tenant, { title: "Open one", projectId: project.id });
    const done = await createTask(f.db, owner, tenant, { title: "Done one", projectId: project.id });
    await updateTask(f.db, owner, tenant, done.id, { status: "done", version: done.version });
    const body = await ministryHomeBody(f.db, owner, tenant);
    expect(body.projects).toEqual([{ id: project.id, name: "Easter outreach", color: expect.anything(), open: 1, done: 1 }]);
    expect(body.followUps).toBe(0);
  });
  it("answers null for a member who may not read the module", async () => {
    const body = await ministryHomeBody(f.db, guest, tenant);
    expect(body.projects).toBeNull();
    expect(body.followUps).toBeNull();
    expect(await myFollowUpCount(f.db, guest, tenant).catch(() => null)).toBeNull();
  });
});
