import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
vi.mock("server-only", () => ({}));
import { users } from "../../src/db/schema";
import { changeMemberAccess } from "../../src/server/access";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createCampaign } from "../../src/server/campaigns";
import { createCampaignTask, updateCampaignTask } from "../../src/server/campaign-boards";
import { createTask, getTask, moveTask, undoCompletion, updateTask } from "../../src/server/crm-tasks";
import { MAX_TASKS_PER_CAMPAIGN, MAX_TASKS_PER_COLUMN } from "../../src/lib/campaign-boards";

// A project board keeps its own rules whichever screen adds or moves the task: its column and project limits, and who can be given its work.
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, campaign: string, board: string;
beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true });
  const people = ["owner-caps", "member-caps", "viewer-caps"];
  await fixture.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.test` })));
  tenant = (await createWorkspace(fixture.db, "owner-caps", "Board caps")).tenantId;
  await putMember(fixture.db, "owner-caps", tenant, "member-caps@example.test", "member");
  await putMember(fixture.db, "owner-caps", tenant, "viewer-caps@example.test", "viewer");
  campaign = (await createCampaign(fixture.db, "owner-caps", tenant, { name: "Synthetic outreach", type: "local_outreach" }, "caps")).id;
  await createCampaignTask(fixture.db, "owner-caps", tenant, campaign, { board: "general", title: "First" });
  board = (await fixture.admin.query("select id from task_projects where campaign_id = $1 and department = 'general'", [campaign])).rows[0].id;
}, 120_000);
afterAll(async () => { await fixture?.close(); });

const add = (title: string, extra: object = {}) => createTask(fixture.db, "owner-caps", tenant, { title, projectId: board, ...extra });
const version = async (id: string) => (await getTask(fixture.db, "owner-caps", tenant, id)).version;
// Rows are only taken in the name of the signed-in person.
const asOwner = () => fixture.admin.query("select set_config('app.user_id', 'owner-caps', false)");
const fill = async (status: string, count: number) => (await asOwner(), fixture.admin.query(`insert into crm_tasks(tenant_id, title, project_id, status, board_position, created_by, completed_at)
  select $1, 'Filled ' || g, $2, $3::text, g, 'owner-caps', case when $3::text = 'done' then now() end from generate_series(1, $4::int) g`, [tenant, board, status, count]));

it("gives a project's task only to somebody who can work on projects", async () => {
  await expect(add("For a viewer", { assigneeUserId: "viewer-caps" })).rejects.toMatchObject({ status: 400 });
  const task = await add("For a member", { assigneeUserId: "member-caps" });
  await expect(updateTask(fixture.db, "owner-caps", tenant, task.id, { version: task.version, assigneeUserId: "viewer-caps" })).rejects.toMatchObject({ status: 400 });
  // A task of no project stays open to everybody, and cannot take its viewer onto a board with it.
  const own = await createTask(fixture.db, "owner-caps", tenant, { title: "Own", assigneeUserId: "viewer-caps" });
  await expect(updateTask(fixture.db, "owner-caps", tenant, own.id, { version: own.version, projectId: board })).rejects.toMatchObject({ status: 400 });
});

it("keeps a column and a project to their limits from the task screens too", async () => {
  const waiting = await add("Waiting", { status: "in_progress" });
  await fill("open", MAX_TASKS_PER_COLUMN);
  await expect(add("One too many")).rejects.toMatchObject({ status: 409 });
  await expect(updateTask(fixture.db, "owner-caps", tenant, waiting.id, { version: await version(waiting.id), status: "open" })).rejects.toMatchObject({ status: 409 });
  await expect(moveTask(fixture.db, "owner-caps", tenant, waiting.id, { version: await version(waiting.id), status: "open", index: 0 })).rejects.toMatchObject({ status: 409 });
  // Room elsewhere on the board is still taken, and an edit in the full column saves.
  await add("Elsewhere", { status: "in_progress" });
  const filled = (await fixture.admin.query("select id, version from crm_tasks where title = 'Filled 1' and status = 'open'")).rows[0];
  await updateTask(fixture.db, "owner-caps", tenant, filled.id, { version: filled.version, title: "Renamed" });

  const have = (await fixture.admin.query("select count(*)::int as n from crm_tasks where campaign_id = $1 and not is_milestone", [campaign])).rows[0].n as number;
  await fill("done", MAX_TASKS_PER_COLUMN - 1);
  await fill("in_progress", MAX_TASKS_PER_COLUMN - 10);
  const left = MAX_TASKS_PER_CAMPAIGN - have - (MAX_TASKS_PER_COLUMN - 1) - (MAX_TASKS_PER_COLUMN - 10);
  // The rest goes on a second board of the same project, so no column is what stops the next one.
  await createCampaignTask(fixture.db, "owner-caps", tenant, campaign, { board: "general", title: "x", status: "done" });
  const other = randomUUID();
  await fixture.admin.query("insert into task_projects(tenant_id, id, campaign_id, department, name, created_by, position) values ($1, $2, $3, 'volunteers', 'Volunteers board', 'owner-caps', 9)", [tenant, other, campaign]);
  await asOwner();
  await fixture.admin.query(`insert into crm_tasks(tenant_id, title, project_id, status, board_position, created_by) select $1, 'More ' || g, $2, 'open', g, 'owner-caps' from generate_series(1, $3::int) g`, [tenant, other, left - 1]);
  await expect(createTask(fixture.db, "owner-caps", tenant, { title: "Past the limit", projectId: other, status: "in_progress" })).rejects.toMatchObject({ status: 409 });
});

it("never refuses a finish for a full Done column or a full project, and makes no next one where there is no room", async () => {
  const other = (await createCampaign(fixture.db, "owner-caps", tenant, { name: "Long project", type: "local_outreach" }, "long")).id;
  await createCampaignTask(fixture.db, "owner-caps", tenant, other, { board: "general", title: "Start" });
  const own = (await fixture.admin.query("select id from task_projects where campaign_id = $1 and department = 'general'", [other])).rows[0].id as string;
  const put = async (status: string, count: number) => (await asOwner(), fixture.admin.query(`insert into crm_tasks(tenant_id, title, project_id, status, board_position, created_by, completed_at)
    select $1, 'Long ' || g, $2, $3::text, g, 'owner-caps', case when $3::text = 'done' then now() end from generate_series(1, $4::int) g`, [tenant, own, status, count]));
  await put("done", MAX_TASKS_PER_COLUMN);
  const plain = await createTask(fixture.db, "owner-caps", tenant, { title: "Finish me", projectId: own });
  await expect(updateTask(fixture.db, "owner-caps", tenant, plain.id, { version: plain.version, status: "done" })).resolves.toBeDefined();
  const dragged = await createTask(fixture.db, "owner-caps", tenant, { title: "Drag me", projectId: own });
  await expect(moveTask(fixture.db, "owner-caps", tenant, dragged.id, { version: dragged.version, status: "done" })).resolves.toBeDefined();
  // On the board itself too, also dropped at the very end of a long column, and added there already done.
  const board = await createCampaignTask(fixture.db, "owner-caps", tenant, other, { board: "general", title: "On the board" });
  await expect(updateCampaignTask(fixture.db, "owner-caps", tenant, other, board.id, { version: 1, status: "done", position: MAX_TASKS_PER_COLUMN + 2 })).resolves.toBeDefined();
  await expect(createCampaignTask(fixture.db, "owner-caps", tenant, other, { board: "general", title: "Already done", status: "done" })).resolves.toBeDefined();

  const repeating = await createTask(fixture.db, "owner-caps", tenant, { title: "Weekly", projectId: own, repeat: "weekly", dueAt: "2027-03-01T10:00" });
  const have = (await fixture.admin.query("select count(*)::int as n from crm_tasks where campaign_id = $1 and not is_milestone", [other])).rows[0].n as number;
  await put("done", MAX_TASKS_PER_CAMPAIGN - have);
  const finished = await updateTask(fixture.db, "owner-caps", tenant, repeating.id, { version: repeating.version, status: "done" });
  expect(finished).toMatchObject({ noNext: "project" });
  expect(finished).not.toHaveProperty("nextTaskId");
  await expect(createTask(fixture.db, "owner-caps", tenant, { title: "Still full", projectId: own })).rejects.toMatchObject({ status: 409 });
});

const project = async (name: string) => {
  const made = (await createCampaign(fixture.db, "owner-caps", tenant, { name, type: "local_outreach" }, name)).id;
  await createCampaignTask(fixture.db, "owner-caps", tenant, made, { board: "general", title: "Start" });
  const own = (await fixture.admin.query("select id from task_projects where campaign_id = $1 and department = 'general'", [made])).rows[0].id as string;
  const put = async (status: string, count: number) => (await asOwner(), fixture.admin.query(`insert into crm_tasks(tenant_id, title, project_id, status, board_position, created_by, completed_at)
    select $1, 'More ' || g, $2, $3::text, g, 'owner-caps', case when $3::text = 'done' then now() end from generate_series(1, $4::int) g`, [tenant, own, status, count]));
  const weekly = (title: string) => createTask(fixture.db, "owner-caps", tenant, { title, projectId: own, repeat: "weekly", dueAt: "2027-03-01T10:00" });
  const copies = async (title: string) => (await fixture.admin.query("select status from crm_tasks where title = $1 order by created_at", [title])).rows.map((row) => row.status as string);
  return { id: made, own, put, weekly, copies };
};

it("makes the next one when a repeating task is finished on the project's own board", async () => {
  const board = await project("Boarded");
  const task = await board.weekly("Set up chairs");
  const finished = await updateCampaignTask(fixture.db, "owner-caps", tenant, board.id, task.id, { version: task.version, status: "done" });
  expect(await board.copies("Set up chairs")).toEqual(["done", "open"]);
  expect(finished).not.toHaveProperty("noNext");
  // Reopened while the next one is open: refused in words, as from Tasks.
  await expect(updateCampaignTask(fixture.db, "owner-caps", tenant, board.id, task.id, { version: task.version + 1, status: "todo" })).rejects.toMatchObject({ status: 409 });
});

it("says which is full when no next one is made, and undoes a finish into a column that filled meanwhile", async () => {
  const board = await project("Crowded");
  const first = await board.weekly("Unlock doors");
  await board.put("open", MAX_TASKS_PER_COLUMN - 1);
  // The column is full only with this task in it; finishing it makes room, so fill that too.
  await board.put("open", 1);
  expect(await updateTask(fixture.db, "owner-caps", tenant, first.id, { version: first.version, status: "done" })).toMatchObject({ noNext: "column" });
  const second = await createTask(fixture.db, "owner-caps", tenant, { title: "Lock doors", projectId: board.own, status: "in_progress", repeat: "weekly", dueAt: "2027-03-01T10:00" });
  expect(await updateCampaignTask(fixture.db, "owner-caps", tenant, board.id, second.id, { version: second.version, status: "done" })).toMatchObject({ noNext: "column" });
  // Undo puts it back in the full column.
  await expect(undoCompletion(fixture.db, "owner-caps", tenant, first.id, { status: "open", version: first.version + 1 })).resolves.toBeDefined();
});

it("rolls a repeating task with its checklist forward for someone who may only work on projects", async () => {
  await fixture.db.insert(users).values([{ id: "helper-caps", name: "helper-caps", email: "helper-caps@example.test" }]);
  await putMember(fixture.db, "owner-caps", tenant, "helper-caps@example.test", "member");
  await changeMemberAccess(fixture.db, "owner-caps", tenant, { userId: "helper-caps", role: "collaborator", grants: { campaigns: "manage" } });
  const board = await project("Helped");
  const task = await createTask(fixture.db, "owner-caps", tenant, { title: "Print sheets", projectId: board.own, repeat: "weekly", dueAt: "2027-03-01T10:00", subtasks: ["Buy paper"] });
  await updateCampaignTask(fixture.db, "helper-caps", tenant, board.id, task.id, { version: task.version, status: "done" });
  expect(await board.copies("Print sheets")).toEqual(["done", "open"]);
});

it("refuses in words to clear a repeating task's due date on the board, and changes nothing", async () => {
  const board = await project("Dated");
  const task = await board.weekly("Open the hall");
  const before = await getTask(fixture.db, "owner-caps", tenant, task.id);
  await expect(updateCampaignTask(fixture.db, "owner-caps", tenant, board.id, task.id, { version: task.version, dueDate: null }))
    .rejects.toMatchObject({ status: 400, message: "A repeating task needs a due date." });
  expect(await getTask(fixture.db, "owner-caps", tenant, task.id)).toMatchObject({ version: task.version, repeat: "weekly", dueAt: before.dueAt });
  // Another date is still saved, and a task that does not repeat may lose its date.
  await expect(updateCampaignTask(fixture.db, "owner-caps", tenant, board.id, task.id, { version: task.version, dueDate: "2027-03-08" })).resolves.toBeDefined();
  const plain = await createTask(fixture.db, "owner-caps", tenant, { title: "Once", projectId: board.own, dueAt: "2027-03-01T10:00" });
  await expect(updateCampaignTask(fixture.db, "owner-caps", tenant, board.id, plain.id, { version: plain.version, dueDate: null })).resolves.toBeDefined();
});
