import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createTask, listTasks, taskBucketCounts, updateTask } from "../../src/server/crm-tasks";
import { taskQuery } from "../../src/lib/crm-tasks";

// The four counts behind the phone Tasks cards must equal the list's own result for the same chip (a card and the list it opens agree).
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string;
const query = (value: Record<string, unknown> = {}) => taskQuery.parse(value);
const hours = (value: number) => new Date(Date.now() + value * 3_600_000).toISOString();

beforeAll(async () => {
  fixture = await testDatabase();
  await fixture.db.insert(users).values(["owner", "member", "viewer", "outsider"].map((id) => ({ id, name: `Synthetic ${id}`, email: `${id}@example.invalid` })));
  tenant = (await createWorkspace(fixture.db, "owner", "Bucket counts")).tenantId;
  for (const [email, role] of [["member", "member"], ["viewer", "viewer"]] as const) await putMember(fixture.db, "owner", tenant, `${email}@example.invalid`, role);
  const mine = (title: string, dueAt?: string) => createTask(fixture.db, "owner", tenant, { title, assigneeUserId: "owner", ...(dueAt ? { dueAt } : {}) });
  await mine("Overdue one", hours(-48)); await mine("Overdue two", hours(-30));
  await mine("Upcoming one", hours(72)); await mine("No date");
  await createTask(fixture.db, "owner", tenant, { title: "Someone else's upcoming", assigneeUserId: "member", dueAt: hours(96) });
  const finished = await mine("Finished", hours(-5));
  await updateTask(fixture.db, "owner", tenant, finished.id, { status: "done", version: finished.version });
});
afterAll(async () => { await fixture?.close(); });

describe("task bucket counts", () => {
  it("count what the list shows for each chip, for my tasks", async () => {
    const counts = await taskBucketCounts(fixture.db, "owner", tenant, query({ assignee: "me" }));
    expect(counts.overdue).toBe(2);
    expect(counts.upcoming).toBe(1);
    expect(counts.done).toBe(1);
    for (const [key, next] of [["today", { status: "open", due: "today" }], ["overdue", { status: "open", due: "overdue" }], ["upcoming", { status: "open", due: "upcoming" }], ["done", { status: "done" }]] as const) {
      expect(counts[key], key).toBe((await listTasks(fixture.db, "owner", tenant, query({ assignee: "me", ...next }))).total);
    }
  });
  it("count everyone's tasks by default, as the list opens", async () => {
    const counts = await taskBucketCounts(fixture.db, "owner", tenant, query());
    expect(counts.upcoming).toBe(2);
    expect((await listTasks(fixture.db, "owner", tenant, query({ status: "open", due: "upcoming" }))).total).toBe(2);
  });
  it("follow the assignee filter and ignore the search", async () => {
    const everyone = await taskBucketCounts(fixture.db, "owner", tenant, query({ assignee: "any" }));
    expect(everyone.upcoming).toBe(2);
    expect((await taskBucketCounts(fixture.db, "owner", tenant, query({ q: "no match here" }))).overdue).toBe(2);
  });
  it("need task read access", async () => {
    await expect(taskBucketCounts(fixture.db, "outsider", tenant, query())).rejects.toMatchObject({ status: expect.any(Number) });
  });
});
