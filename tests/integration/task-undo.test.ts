import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
vi.mock("server-only", () => ({}));
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createTask, getTask, listTasks, updateTask } from "../../src/server/crm-tasks";
import { taskQuery } from "../../src/lib/crm-tasks";

// The writes behind the Tasks screen's Undo (use-task-undo.ts). Synthetic data only.
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string;
beforeAll(async () => {
  fixture = await testDatabase();
  await fixture.db.insert(users).values({ id: "owner-undo", name: "Owner", email: "owner-undo@example.test" });
  tenant = (await createWorkspace(fixture.db, "owner-undo", "Undo")).tenantId;
}, 120_000);
afterAll(async () => { await fixture?.close(); });

describe("undo of a completed repeating task", () => {
  it("deletes the next occurrence it made and reopens the task", async () => {
    const task = await createTask(fixture.db, "owner-undo", tenant, { title: "Weekly call", dueAt: "2027-03-01T10:00", repeat: "weekly", assigneeUserId: "owner-undo" });
    const done = await updateTask(fixture.db, "owner-undo", tenant, task.id, { version: task.version, status: "done" }) as { version: number; nextTaskId?: string };
    expect(done.nextTaskId).toBeTruthy();
    await updateTask(fixture.db, "owner-undo", tenant, done.nextTaskId!, { version: 1, archived: true });
    await updateTask(fixture.db, "owner-undo", tenant, task.id, { version: done.version, status: "open" });
    expect((await getTask(fixture.db, "owner-undo", tenant, task.id)).status).toBe("open");
    expect((await listTasks(fixture.db, "owner-undo", tenant, taskQuery.parse({ status: "all" }))).tasks.map((item) => item.id)).toEqual([task.id]);
  });
});
