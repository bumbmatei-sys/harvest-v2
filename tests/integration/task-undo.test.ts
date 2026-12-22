import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
vi.mock("server-only", () => ({}));
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createTask, getTask, listTasks, undoCompletion, updateTask } from "../../src/server/crm-tasks";
import { taskQuery } from "../../src/lib/crm-tasks";

// Undo of a completion is one server transaction: the next occurrence goes and the task reopens, or neither. Synthetic data only.
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string;
beforeAll(async () => {
  fixture = await testDatabase();
  await fixture.db.insert(users).values(["owner-undo", "viewer-undo"].map((id) => ({ id, name: id, email: `${id}@example.test` })));
  tenant = (await createWorkspace(fixture.db, "owner-undo", "Undo")).tenantId;
  await putMember(fixture.db, "owner-undo", tenant, "viewer-undo@example.test", "viewer");
}, 120_000);
afterAll(async () => { await fixture?.close(); });

async function completeWeekly(title: string) {
  const task = await createTask(fixture.db, "owner-undo", tenant, { title, dueAt: "2027-03-01T10:00", repeat: "weekly", assigneeUserId: "owner-undo" });
  const done = await updateTask(fixture.db, "owner-undo", tenant, task.id, { version: task.version, status: "done" }) as { version: number; nextTaskId?: string };
  expect(done.nextTaskId).toBeTruthy();
  return { id: task.id, version: done.version, next: done.nextTaskId! };
}
const state = async (id: string) => { const task = await getTask(fixture.db, "owner-undo", tenant, id); return { status: task.status, deleted: task.archivedAt !== null }; };

describe("undo of a completed repeating task", () => {
  it("deletes the next occurrence and reopens the task", async () => {
    const run = await completeWeekly("Weekly call");
    await undoCompletion(fixture.db, "owner-undo", tenant, run.id, { status: "open", version: run.version, nextTaskId: run.next });
    expect(await state(run.id)).toEqual({ status: "open", deleted: false });
    expect(await state(run.next)).toMatchObject({ deleted: true });
    expect((await listTasks(fixture.db, "owner-undo", tenant, taskQuery.parse({ status: "all", q: "Weekly call" }))).tasks.map((item) => item.id)).toEqual([run.id]);
  });
  it("keeps the next occurrence when the completed task was edited meanwhile", async () => {
    const run = await completeWeekly("Weekly visit");
    await updateTask(fixture.db, "owner-undo", tenant, run.id, { version: run.version, title: "Weekly visit, edited" });
    await expect(undoCompletion(fixture.db, "owner-undo", tenant, run.id, { status: "open", version: run.version, nextTaskId: run.next })).rejects.toMatchObject({ status: 409 });
    expect(await state(run.next)).toEqual({ status: "open", deleted: false });
    expect(await state(run.id)).toEqual({ status: "done", deleted: false });
  });
  it("refuses when the next occurrence was changed or completed, with a clear message", async () => {
    for (const change of [{ title: "Changed" }, { status: "done" as const }]) {
      const run = await completeWeekly(`Weekly note ${Object.keys(change)[0]}`);
      await updateTask(fixture.db, "owner-undo", tenant, run.next, { version: 1, ...change });
      await expect(undoCompletion(fixture.db, "owner-undo", tenant, run.id, { status: "open", version: run.version, nextTaskId: run.next }))
        .rejects.toMatchObject({ status: 409, message: expect.stringContaining("next task in this series has changed") });
      expect((await state(run.next)).deleted).toBe(false);
      expect((await state(run.id)).status).toBe("done");
    }
  });
  it("refuses without the next occurrence or on a stale version, changing nothing", async () => {
    const run = await completeWeekly("Weekly prayer");
    // Without the next occurrence named, the series index refuses the reopen; with a wrong version nothing changes either.
    await expect(undoCompletion(fixture.db, "owner-undo", tenant, run.id, { status: "open", version: run.version })).rejects.toMatchObject({ status: 409 });
    await expect(undoCompletion(fixture.db, "owner-undo", tenant, run.id, { status: "open", version: run.version + 1, nextTaskId: run.next })).rejects.toMatchObject({ status: 409 });
    expect(await state(run.next)).toEqual({ status: "open", deleted: false });
  });
  it("needs permission to write tasks", async () => {
    const run = await completeWeekly("Weekly thanks");
    await expect(undoCompletion(fixture.db, "viewer-undo", tenant, run.id, { status: "open", version: run.version, nextTaskId: run.next })).rejects.toMatchObject({ status: 403 });
    expect(await state(run.next)).toEqual({ status: "open", deleted: false });
    expect((await state(run.id)).status).toBe("done");
  });
  it("reopens a task that does not repeat, to the status it had", async () => {
    const task = await createTask(fixture.db, "owner-undo", tenant, { title: "Once", status: "in_progress" });
    const done = await updateTask(fixture.db, "owner-undo", tenant, task.id, { version: task.version, status: "done" }) as { version: number };
    await undoCompletion(fixture.db, "owner-undo", tenant, task.id, { status: "in_progress", version: done.version });
    expect((await state(task.id)).status).toBe("in_progress");
  });
});
