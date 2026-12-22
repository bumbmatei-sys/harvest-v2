import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { changeMemberAccess } from "../../src/server/access";
import { getWorkspace, putMember } from "../../src/server/workspaces";
import { createContact } from "../../src/server/contacts";
import { createCompany } from "../../src/server/companies";
import { createDeal, listPipelines } from "../../src/server/crm-deals";
import { createTask, getTask, getTaskBoard, listTaskCalendar, listTasks, moveTask, updateTask } from "../../src/server/crm-tasks";
import { createTaskProject, listTaskProjects, updateTaskProject } from "../../src/server/task-projects";
import { withTenant } from "../../src/server/tenancy";
import { can } from "../../src/lib/permissions";
import { taskBoardQuery, taskCalendarQuery, taskQuery, zonedDay, instantToZoned } from "../../src/lib/crm-tasks";
import { GET as boardRoute } from "../../src/app/api/workspaces/[tenantId]/crm/tasks/board/route";
import { GET as calendarRoute } from "../../src/app/api/workspaces/[tenantId]/crm/tasks/calendar/route";
import { POST as moveRoute } from "../../src/app/api/workspaces/[tenantId]/crm/tasks/[taskId]/move/route";
import { GET as taskRoute, PATCH as patchRoute } from "../../src/app/api/workspaces/[tenantId]/crm/tasks/[taskId]/route";
import { GET as listRoute, POST as createRoute } from "../../src/app/api/workspaces/[tenantId]/crm/tasks/route";
import { GET as projectsRoute, POST as newProjectRoute } from "../../src/app/api/workspaces/[tenantId]/crm/task-projects/route";
import { PATCH as projectRoute } from "../../src/app/api/workspaces/[tenantId]/crm/task-projects/[projectId]/route";

// Tasks T1a: migration 0193 (projects, In progress, board order, repeat, subtasks, Tasks under Office), RLS, services and routes.
// Runs under a restricted migration owner, so the grant copy and the policies are exercised as on a hosted database.
let f: Awaited<ReturnType<typeof testDatabase>>;
vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ getDb: () => f.db }));
vi.mock("@/server/http", async (actual) => ({
  ...await actual<typeof import("../../src/server/http")>(),
  verifyOrigin: () => {},
  verifiedUser: async (request: Request) => request.headers.get("x-test-user"),
}));

const tenant = randomUUID(), elsewhere = randomUUID();
const owner = "t1a-owner", member = "t1a-member", viewer = "t1a-viewer", guest = "t1a-guest", outsider = "t1a-outsider";
const crmView = "t1a-crm-view", crmManage = "t1a-crm-manage", office = "t1a-office", officeCrm = "t1a-office-crm", tasksOnly = "t1a-tasks-only", later = "t1a-later";
const inviteCrm = randomUUID(), inviteOffice = randomUUID(), inviteAccepted = randomUUID();
const hash = () => randomUUID().replace(/-/g, "").repeat(2);
// Input errors are thrown before the transaction starts (synchronously), so a call may throw or reject.
const rejects = async (run: Promise<unknown> | (() => Promise<unknown>), status: number) =>
  expect(await Promise.resolve().then(() => (typeof run === "function" ? run() : run)).then(() => null, (error) => error?.status ?? error)).toBe(status);
const raw = (user: string, query: ReturnType<typeof sql>) => withTenant(f.db, user, tenant, "workspace:read", async (tx) => (await tx.execute(query)).rows as Record<string, unknown>[]);
const query = (value: Record<string, unknown> = {}) => taskQuery.parse(value);
const call = async (handler: (request: Request, context: never) => Promise<Response>, user: string, url: string, params: Record<string, string>, body?: unknown, method = "GET") => {
  const response = await handler(new Request(`http://localhost${url}`, { method, headers: { "x-test-user": user, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }),
    { params: Promise.resolve(params) } as never);
  return { status: response.status, body: await response.json() };
};

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true, beforeTaskProjectsMigration: async (admin) => {
    // State before 0193: tasks follow the CRM grant. Collaborators with every relevant mix, and invitations.
    const people = [owner, member, viewer, guest, crmView, crmManage, office, officeCrm, outsider, "t1a-invitee"];
    for (const id of people) await admin.query("insert into users (id, name, email) values ($1, $2, $3)", [id, `Synthetic ${id}`, `${id}@example.invalid`]);
    await admin.query("insert into workspaces (tenant_id, name, created_by) values ($1, 'Tasks ministry', $2), ($3, 'Other ministry', $4)", [tenant, owner, elsewhere, outsider]);
    await admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1, $2, 'owner'), ($3, $4, 'owner')", [tenant, owner, elsewhere, outsider]);
    for (const [user, role] of [[member, "member"], [viewer, "viewer"], [guest, "guest"], [crmView, "collaborator"], [crmManage, "collaborator"], [office, "collaborator"], [officeCrm, "collaborator"]]) {
      await admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1, $2, $3)", [tenant, user, role]);
    }
    for (const [user, area, level] of [[crmView, "crm", "view"], [crmManage, "crm", "manage"], [crmManage, "social", "view"], [office, "office", "manage"], [officeCrm, "office", "view"], [officeCrm, "crm", "view"]]) {
      await admin.query("insert into workspace_member_access (tenant_id, user_id, area, level, granted_by) values ($1, $2, $3, $4, $5)", [tenant, user, area, level, owner]);
    }
    await admin.query(`insert into workspace_invitations (tenant_id, id, email, role, grants, token_hash, created_by) values
      ($1, $2, 'pending-crm@example.invalid', 'collaborator', '{"crm":"manage","office":"view"}', $4, $5),
      ($1, $3, 'pending-office@example.invalid', 'collaborator', '{"office":"manage"}', $6, $5)`, [tenant, inviteCrm, inviteOffice, hash(), owner, hash()]);
    await admin.query(`insert into workspace_invitations (tenant_id, id, email, role, grants, token_hash, created_by, status, responded_at, accepted_by) values
      ($1, $2, 't1a-invitee@example.invalid', 'collaborator', '{"crm":"view"}', $3, $4, 'accepted', now(), 't1a-invitee')`, [tenant, inviteAccepted, hash(), owner]);
  } });
  await f.db.insert(users).values([{ id: tasksOnly, name: "Synthetic tasks only", email: `${tasksOnly}@example.invalid` }, { id: later, name: "Synthetic later", email: `${later}@example.invalid` }]);
  for (const user of [tasksOnly, later]) await putMember(f.db, owner, tenant, `${user}@example.invalid`, "viewer");
  await changeMemberAccess(f.db, owner, tenant, { userId: tasksOnly, role: "collaborator", grants: { tasks: "manage" } });
}, 180_000);
afterAll(async () => { await f?.close(); });

describe("0193: Tasks move to Office's Tasks sub-grant", () => {
  it("copies each CRM grant to Tasks at the same level and leaves every other grant alone", async () => {
    const { rows } = await f.admin.query("select user_id, area, level from workspace_member_access where tenant_id = $1 order by user_id, area", [tenant]);
    expect(rows).toEqual([
      { user_id: crmManage, area: "crm", level: "manage" }, { user_id: crmManage, area: "social", level: "view" }, { user_id: crmManage, area: "tasks", level: "manage" },
      { user_id: crmView, area: "crm", level: "view" }, { user_id: crmView, area: "tasks", level: "view" },
      { user_id: office, area: "office", level: "manage" },
      { user_id: officeCrm, area: "crm", level: "view" }, { user_id: officeCrm, area: "office", level: "view" }, { user_id: officeCrm, area: "tasks", level: "view" },
      { user_id: tasksOnly, area: "tasks", level: "manage" },
    ]);
    expect((await getWorkspace(f.db, crmManage, tenant)).role).toBe("collaborator;crm=manage;social=view;tasks=manage");
    expect((await getWorkspace(f.db, office, tenant)).role).toBe("collaborator;office=manage");
  });
  it("carries the copy into pending invitations only", async () => {
    const { rows } = await f.admin.query("select id, grants from workspace_invitations where tenant_id = $1", [tenant]);
    const grants = Object.fromEntries(rows.map((row) => [row.id, row.grants]));
    expect(grants[inviteCrm]).toEqual({ crm: "manage", office: "view", tasks: "manage" });
    expect(grants[inviteOffice]).toEqual({ office: "manage" });
    expect(grants[inviteAccepted]).toEqual({ crm: "view" });
  });
  it("keeps task access exactly where it was for every member, in the code and in the database", async () => {
    const reads = { [owner]: true, [member]: true, [viewer]: true, [crmView]: true, [crmManage]: true, [officeCrm]: true, [office]: false, [guest]: false };
    const writes: Record<string, boolean> = { [owner]: true, [member]: true, [viewer]: false, [crmView]: false, [crmManage]: true, [officeCrm]: false, [office]: false, [guest]: false };
    for (const [user, allowed] of Object.entries(reads)) {
      const read = await withTenant(f.db, user, tenant, "tasks:read", async () => true).catch(() => false);
      expect(read, `${user} read`).toBe(allowed);
      const write = await withTenant(f.db, user, tenant, "tasks:write", async () => true).catch(() => false);
      expect(write, `${user} write`).toBe(writes[user]);
      const db = await raw(user, sql`select public.task_access(${tenant}::uuid, false) as read, public.task_access(${tenant}::uuid, true) as write`).catch(() => [{ read: false, write: false }]);
      expect(db[0], `${user} database`).toEqual({ read: allowed, write: writes[user] });
    }
  });
  it("accepts Tasks as a grant and, from now on, a CRM grant alone gives no tasks", async () => {
    await changeMemberAccess(f.db, owner, tenant, { userId: later, role: "collaborator", grants: { crm: "manage" } });
    await rejects(withTenant(f.db, later, tenant, "tasks:read", async () => 1), 403);
    await changeMemberAccess(f.db, owner, tenant, { userId: later, role: "collaborator", grants: { tasks: "view" } });
    await expect(withTenant(f.db, later, tenant, "tasks:read", async () => 1)).resolves.toBe(1);
    await rejects(withTenant(f.db, later, tenant, "contacts:read", async () => 1), 403);
    await rejects(withTenant(f.db, later, tenant, "office:mail", async () => 1), 403);
    await rejects(withTenant(f.db, later, tenant, "docs:read", async () => 1), 403);
  });
});

describe("schema and RLS", () => {
  it("forces RLS on the new tables and grants columns, not whole tables", async () => {
    const { rows } = await f.admin.query("select relname, relrowsecurity, relforcerowsecurity from pg_class where relname in ('task_projects','crm_task_subtasks') order by relname");
    expect(rows).toEqual([{ relname: "crm_task_subtasks", relrowsecurity: true, relforcerowsecurity: true }, { relname: "task_projects", relrowsecurity: true, relforcerowsecurity: true }]);
    const privileges = async (table: string) => (await f.admin.query("select privilege_type from information_schema.role_table_grants where grantee = 'harvest_app' and table_name = $1 order by 1", [table])).rows.map((row) => row.privilege_type);
    expect(await privileges("task_projects")).toEqual(["INSERT", "SELECT"]);
    expect(await privileges("crm_task_subtasks")).toEqual(["DELETE", "INSERT", "SELECT"]);
    const columns = (await f.admin.query("select column_name from information_schema.column_privileges where grantee = 'harvest_app' and table_name = 'crm_tasks' and privilege_type = 'UPDATE' order by 1")).rows.map((row) => row.column_name);
    expect(columns).toEqual(expect.arrayContaining(["project_id", "board_position", "repeat", "series_id"]));
    expect(columns).not.toContain("created_by");
  });
  it("lets readers see projects and subtasks, writers change them, and nobody else either", async () => {
    const project = await createTaskProject(f.db, owner, tenant, { name: "RLS check" });
    const task = await createTask(f.db, owner, tenant, { title: "RLS task", projectId: project.id, subtasks: ["One"] });
    for (const [user, visible] of [[viewer, 1], [crmView, 1], [tasksOnly, 1], [office, 0], [later, 1]] as const) {
      expect((await raw(user, sql`select count(*)::int as n from task_projects where id = ${project.id}::uuid`))[0].n, user).toBe(visible);
      expect((await raw(user, sql`select count(*)::int as n from crm_task_subtasks where task_id = ${task.id}::uuid`))[0].n, user).toBe(visible);
    }
    for (const user of [viewer, crmView, office]) {
      await expect(raw(user, sql`insert into task_projects (tenant_id, name, created_by) values (${tenant}::uuid, ${`By ${user}`}, ${user})`), user).rejects.toThrow();
      expect((await raw(user, sql`update crm_task_subtasks set title = 'Changed' where task_id = ${task.id}::uuid returning id`)).length, user).toBe(0);
      expect((await raw(user, sql`delete from crm_task_subtasks where task_id = ${task.id}::uuid returning id`)).length, user).toBe(0);
    }
    // A writer cannot insert for another author or into another ministry, and nobody deletes a project.
    await expect(raw(tasksOnly, sql`insert into task_projects (tenant_id, name, created_by) values (${tenant}::uuid, 'Forged', ${owner})`)).rejects.toThrow();
    await expect(raw(owner, sql`insert into task_projects (tenant_id, name, created_by) values (${elsewhere}::uuid, 'Elsewhere', ${owner})`)).rejects.toThrow();
    await expect(raw(owner, sql`delete from task_projects where id = ${project.id}::uuid`)).rejects.toThrow();
    expect(await f.db.execute(sql`select count(*)::int as n from task_projects`).then((result) => result.rows[0].n)).toBe(0);
    expect((await raw(outsider, sql`select 1`).catch((error) => error.status))).toBe(403);
  });
  it("allows one open occurrence per series and requires a due date and series for a repeat", async () => {
    const series = randomUUID();
    const insert = (status: string, repeat = "weekly", due: string | null = "2026-12-10T09:00:00Z") => raw(owner,
      sql`insert into crm_tasks (tenant_id, title, created_by, status, repeat, series_id, due_at, completed_at) values (${tenant}::uuid, 'Series', ${owner}, ${status}, ${repeat}, ${series}::uuid, ${due}::timestamptz, ${status === "done" ? sql`now()` : sql`null`})`);
    await insert("done"); await insert("open");
    await expect(insert("in_progress")).rejects.toThrow();
    await expect(insert("open", "daily", null)).rejects.toThrow();
    await expect(raw(owner, sql`insert into crm_tasks (tenant_id, title, created_by, status) values (${tenant}::uuid, 'Bad', ${owner}, 'blocked')`)).rejects.toThrow();
  });
});

describe("projects", () => {
  it("creates, lists with counts, refuses duplicate active names, reorders, archives and restores under the version", async () => {
    const a = await createTaskProject(f.db, owner, tenant, { name: "Ministry" });
    const b = await createTaskProject(f.db, member, tenant, { name: "Outreach", color: "accent-support-2" });
    await rejects(createTaskProject(f.db, tasksOnly, tenant, { name: " ministry " }), 409);
    await rejects(createTaskProject(f.db, viewer, tenant, { name: "Viewer" }), 403);
    await rejects(createTaskProject(f.db, crmView, tenant, { name: "Viewer" }), 403);
    await rejects(() => createTaskProject(f.db, owner, tenant, { name: "Bad", color: "#ff0000" } as never), 400);
    const t = await createTask(f.db, owner, tenant, { title: "Counted", projectId: a.id });
    await moveTask(f.db, owner, tenant, t.id, { status: "done", version: t.version });
    await createTask(f.db, owner, tenant, { title: "Open one", projectId: a.id });
    const listed = await listTaskProjects(f.db, viewer, tenant);
    expect(listed.projects.find((p) => p.id === a.id)).toMatchObject({ name: "Ministry", open: 1, done: 1, color: "accent-support-1" });
    // Move Outreach to the front.
    const moved = await updateTaskProject(f.db, owner, tenant, b.id, { position: 0, version: b.version });
    expect(moved.position).toBe(0);
    expect((await listTaskProjects(f.db, owner, tenant)).projects.map((p) => p.name).slice(0, 2)).toEqual(["Outreach", "RLS check"]);
    await rejects(updateTaskProject(f.db, owner, tenant, b.id, { name: "Stale", version: b.version }), 409);
    const archived = await updateTaskProject(f.db, owner, tenant, a.id, { archived: true, version: (await listTaskProjects(f.db, owner, tenant)).projects.find((p) => p.id === a.id)!.version });
    expect((await listTaskProjects(f.db, owner, tenant, { archived: "1" })).projects.map((p) => p.id)).toContain(a.id);
    // The name is free again while archived; restoring then conflicts.
    const again = await createTaskProject(f.db, owner, tenant, { name: "MINISTRY" });
    await rejects(updateTaskProject(f.db, owner, tenant, a.id, { archived: false, version: archived.version }), 409);
    await updateTaskProject(f.db, owner, tenant, again.id, { name: "Ministry 2", version: 1 });
    expect((await updateTaskProject(f.db, owner, tenant, a.id, { archived: false, version: archived.version })).version).toBe(archived.version + 1);
    const audit = (await f.admin.query("select action, metadata from audit_logs where target_id = $1 order by created_at", [b.id])).rows;
    expect(audit).toEqual([{ action: "task_project.create", metadata: { color: "accent-support-2" } }, { action: "task_project.update", metadata: { fields: "position" } }]);
  });
  it("refuses tasks into an archived project, keeps tasks already there, and limits a ministry to 100 active projects", async () => {
    const p = await createTaskProject(f.db, owner, tenant, { name: "Soon archived" });
    const kept = await createTask(f.db, owner, tenant, { title: "Kept", projectId: p.id });
    const archived = await updateTaskProject(f.db, owner, tenant, p.id, { archived: true, version: p.version });
    await rejects(createTask(f.db, owner, tenant, { title: "Late", projectId: p.id }), 409);
    expect(await getTask(f.db, owner, tenant, kept.id)).toMatchObject({ projectId: p.id, projectArchived: true });
    await rejects(createTask(f.db, owner, tenant, { title: "Nowhere", projectId: randomUUID() }), 404);
    const active = (await listTaskProjects(f.db, owner, tenant)).projects.length;
    for (let n = active; n < 100; n += 1) await createTaskProject(f.db, owner, tenant, { name: `Filler ${n}` });
    await rejects(createTaskProject(f.db, owner, tenant, { name: "One too many" }), 409);
    await rejects(updateTaskProject(f.db, owner, tenant, p.id, { archived: false, version: archived.version }), 409);
    // Free the room again for the rest of the file.
    for (const project of (await listTaskProjects(f.db, owner, tenant)).projects.filter((item) => item.name.startsWith("Filler"))) {
      await updateTaskProject(f.db, owner, tenant, project.id, { archived: true, version: project.version });
    }
  });
});

describe("tasks: statuses, subtasks, board, move and repeat", () => {
  let project: string;
  beforeAll(async () => { project = (await createTaskProject(f.db, owner, tenant, { name: "Board" })).id; });
  it("creates with subtasks and repeat; reads them back; refuses repeat without a due date", async () => {
    await rejects(createTask(f.db, owner, tenant, { title: "No due", repeat: "daily" }), 400);
    const created = await createTask(f.db, owner, tenant, { title: "Weekly visit", projectId: project, repeat: "weekly", dueAt: "2026-12-04T09:00", subtasks: ["Call", "Bring food"], assigneeUserId: member });
    const task = await getTask(f.db, member, tenant, created.id);
    expect(task).toMatchObject({ repeat: "weekly", seriesId: created.id, status: "open", projectName: "Board", subtasksTotal: 2, subtasksDone: 0 });
    expect(task.subtasks.map((item) => [item.title, item.done, item.position])).toEqual([["Call", false, 0], ["Bring food", false, 1]]);
    const [event] = (await f.admin.query("select payload from outbox_events where idempotency_key = $1", [`crm:task:${created.id}:created`])).rows;
    expect(event.payload).toMatchObject({ projectId: project, repeat: "weekly", seriesId: created.id, subtasks: { total: 2, done: 0 } });
    expect(JSON.stringify(event.payload)).not.toContain("Bring food");
  });
  it("replaces subtasks as a full list under the version, auditing counts only", async () => {
    const created = await createTask(f.db, owner, tenant, { title: "Checklist", subtasks: ["A", "B", "C"] });
    const [a, , c] = (await getTask(f.db, owner, tenant, created.id)).subtasks;
    const updated = await updateTask(f.db, member, tenant, created.id, { version: created.version, subtasks: [{ id: c.id, title: "C", done: true }, { id: a.id, title: "A renamed" }, { title: "D" }] });
    expect(updated.version).toBe(created.version + 1);
    const after = await getTask(f.db, owner, tenant, created.id);
    expect(after.subtasks.map((item) => [item.title, item.done])).toEqual([["C", true], ["A renamed", false], ["D", false]]);
    const [log] = (await f.admin.query("select metadata from audit_logs where target_id = $1 and action = 'task.subtasks'", [created.id])).rows;
    expect(log.metadata).toEqual({ total: "3", done: "1", added: "1", removed: "1" });
    expect(await updateTask(f.db, member, tenant, created.id, { version: updated.version, subtasks: after.subtasks.map(({ id, title, done }) => ({ id, title, done })) })).toEqual({ id: created.id, version: updated.version });
    await rejects(updateTask(f.db, member, tenant, created.id, { version: updated.version, subtasks: [{ id: randomUUID(), title: "Foreign" }] }), 400);
    await rejects(() => updateTask(f.db, member, tenant, created.id, { version: updated.version, subtasks: Array.from({ length: 51 }, (_, n) => ({ title: `S${n}` })) }), 400);
    await rejects(updateTask(f.db, viewer, tenant, created.id, { version: updated.version, subtasks: [] }), 403);
  });
  it("treats In progress as open in lists and counts; filters by status, project and by_today", async () => {
    const mine = await createTask(f.db, member, tenant, { title: "Started", status: "in_progress", projectId: project, assigneeUserId: member, dueAt: new Date(Date.now() - 86_400_000).toISOString() });
    const titles = async (value: Record<string, unknown>) => (await listTasks(f.db, member, tenant, query(value))).tasks.map((task) => task.title);
    expect(await titles({})).toContain("Started");
    expect(await titles({ status: "in_progress" })).toEqual(["Started"]);
    expect(await titles({ status: "todo" })).not.toContain("Started");
    expect(await titles({ due: "overdue" })).toContain("Started");
    expect(await titles({ due: "by_today" })).toContain("Started");
    expect(await titles({ project: "none", assignee: "any" })).not.toContain("Started");
    expect(await titles({ project, assignee: "any", status: "all" })).toEqual(expect.arrayContaining(["Started", "Weekly visit"]));
    await rejects(listTasks(f.db, member, tenant, query({ project: randomUUID() })), 404);
    await moveTask(f.db, member, tenant, mine.id, { status: "done", version: mine.version });
    expect(await titles({ due: "by_today" })).not.toContain("Started");
  });
  it("orders a project board by position, reorders a column in one move and moves between columns under the version", async () => {
    const board = await createTaskProject(f.db, owner, tenant, { name: "Kanban" });
    const ids: { id: string; version: number }[] = [];
    for (const title of ["First", "Second", "Third"]) ids.push(await createTask(f.db, owner, tenant, { title, projectId: board.id }));
    const column = async (status: string) => (await getTaskBoard(f.db, viewer, tenant, taskBoardQuery.parse({ project: board.id, assignee: "any" }))).columns.find((item) => item.status === status)!;
    expect((await column("open")).tasks.map((task) => [task.title, task.boardPosition])).toEqual([["First", 0], ["Second", 1], ["Third", 2]]);
    const third = await moveTask(f.db, owner, tenant, ids[2].id, { status: "open", index: 0, version: ids[2].version });
    expect((await column("open")).tasks.map((task) => [task.title, task.boardPosition])).toEqual([["Third", 0], ["First", 1], ["Second", 2]]);
    await rejects(moveTask(f.db, owner, tenant, ids[2].id, { status: "in_progress", version: ids[2].version }), 409);
    await moveTask(f.db, owner, tenant, ids[2].id, { status: "in_progress", version: third.version });
    await moveTask(f.db, owner, tenant, ids[0].id, { status: "in_progress", index: 0, version: ids[0].version });
    expect((await column("in_progress")).tasks.map((task) => task.title)).toEqual(["First", "Third"]);
    expect((await column("open"))).toMatchObject({ total: 1 });
    // Into Done completes; out of Done reopens.
    const done = await moveTask(f.db, owner, tenant, ids[1].id, { status: "done", index: 5, version: ids[1].version });
    expect(await getTask(f.db, owner, tenant, ids[1].id)).toMatchObject({ status: "done", completedAt: expect.any(Date) });
    const reopened = await moveTask(f.db, owner, tenant, ids[1].id, { status: "open", version: done.version });
    expect(await getTask(f.db, owner, tenant, ids[1].id)).toMatchObject({ status: "open", completedAt: null, version: reopened.version });
    const audit = (await f.admin.query("select action from audit_logs where target_id = $1 order by created_at", [ids[1].id])).rows.map((row) => row.action);
    expect(audit).toEqual(["task.create", "task.complete", "task.reopen"]);
    await rejects(moveTask(f.db, viewer, tenant, ids[1].id, { status: "done", version: reopened.version }), 403);
    // The all-tasks board orders by due date and pages Done by 50.
    const all = await getTaskBoard(f.db, owner, tenant, taskBoardQuery.parse({ assignee: "any" }));
    expect(all.columns.map((item) => item.status)).toEqual(["open", "in_progress", "done"]);
  });
  it("completing a repeating task creates the next occurrence in the same transaction; reopening the old one then conflicts", async () => {
    const due = new Date(Date.now() - 3 * 86_400_000);
    const created = await createTask(f.db, owner, tenant, { title: "Daily prayer", repeat: "daily", dueAt: due.toISOString(), projectId: project, assigneeUserId: member, subtasks: ["Read", "Pray"] });
    const [read] = (await getTask(f.db, owner, tenant, created.id)).subtasks;
    const ticked = await updateTask(f.db, member, tenant, created.id, { version: created.version, subtasks: [{ id: read.id, title: "Read", done: true }, { title: "Pray" }] });
    const completed = await updateTask(f.db, member, tenant, created.id, { version: ticked.version, status: "done" });
    expect(completed.nextTaskId).toEqual(expect.any(String));
    const next = await getTask(f.db, member, tenant, completed.nextTaskId!);
    expect(next).toMatchObject({ title: "Daily prayer", status: "open", repeat: "daily", seriesId: created.id, projectId: project, assigneeUserId: member, subtasksDone: 0, subtasksTotal: 2 });
    expect(zonedDay(next.dueAt!, "Europe/Berlin")).toBe(zonedDay(new Date(), "Europe/Berlin"));
    expect(instantToZoned(next.dueAt!, "Europe/Berlin").slice(11)).toBe(instantToZoned(due, "Europe/Berlin").slice(11));
    const [log] = (await f.admin.query("select metadata from audit_logs where target_id = $1 and action = 'task.create'", [next.id])).rows;
    expect(log.metadata).toMatchObject({ seriesId: created.id, repeatOf: created.id });
    // One open occurrence per series.
    await rejects(updateTask(f.db, member, tenant, created.id, { version: completed.version, status: "open" }), 409);
    // Archiving an occurrence creates none; then the old one may reopen.
    const archived = await updateTask(f.db, member, tenant, next.id, { version: next.version, archived: true });
    expect(archived.nextTaskId).toBeUndefined();
    await expect(updateTask(f.db, member, tenant, created.id, { version: completed.version, status: "open" })).resolves.toMatchObject({ id: created.id });
    // Turning repeat off ends the series: completing creates nothing.
    const current = await getTask(f.db, member, tenant, created.id);
    const off = await updateTask(f.db, member, tenant, created.id, { version: current.version, repeat: "none" });
    expect((await updateTask(f.db, member, tenant, created.id, { version: off.version, status: "done" })).nextTaskId).toBeUndefined();
    // Turning repeat on gives a task its own series; clearing the due date of a repeating task is refused.
    const plain = await createTask(f.db, owner, tenant, { title: "Plain", dueAt: "2026-12-20T10:00" });
    const on = await updateTask(f.db, owner, tenant, plain.id, { version: plain.version, repeat: "monthly" });
    expect(await getTask(f.db, owner, tenant, plain.id)).toMatchObject({ repeat: "monthly", seriesId: plain.id });
    await rejects(updateTask(f.db, owner, tenant, plain.id, { version: on.version, dueAt: "" }), 400);
    await rejects(moveTask(f.db, owner, tenant, next.id, { status: "done", version: archived.version }), 404);
  });
});

describe("CRM link labels under Office access", () => {
  let linked: string, person: string, organization: string, deal: string;
  beforeAll(async () => {
    person = (await createContact(f.db, owner, tenant, { name: "Synthetic Lydia" })).id;
    organization = (await createCompany(f.db, owner, tenant, { name: "Purple Cloth Co" })).id;
    await listPipelines(f.db, owner, tenant);
    deal = (await createDeal(f.db, owner, tenant, { name: "Cloth order", companyId: organization })).id;
    linked = (await createTask(f.db, owner, tenant, { title: "Linked", contactId: person, companyId: organization, opportunityId: deal, assigneeUserId: tasksOnly, dueAt: new Date(Date.now() + 3_600_000).toISOString() })).id;
  });
  it("names linked records only for readers with CRM read, in the task, list, board and calendar", async () => {
    const hidden = { contactId: person, companyId: organization, opportunityId: deal, contactName: null, companyName: null, dealName: null };
    expect(await getTask(f.db, tasksOnly, tenant, linked)).toMatchObject(hidden);
    expect((await listTasks(f.db, tasksOnly, tenant, query())).tasks.find((task) => task.id === linked)).toMatchObject(hidden);
    const board = await getTaskBoard(f.db, tasksOnly, tenant, taskBoardQuery.parse({}));
    expect(board.columns[0].tasks.find((task) => task.id === linked)).toMatchObject(hidden);
    expect(await getTask(f.db, crmView, tenant, linked)).toMatchObject({ contactName: "Synthetic Lydia", companyName: "Purple Cloth Co", dealName: "Cloth order" });
    expect(await getTask(f.db, owner, tenant, linked)).toMatchObject({ contactName: "Synthetic Lydia" });
    // A plain viewer keeps the original rule: organizations and deals, not people.
    expect(await getTask(f.db, viewer, tenant, linked)).toMatchObject({ contactName: null, companyName: "Purple Cloth Co", dealName: "Cloth order" });
    const today = zonedDay(new Date(), "Europe/Berlin"), to = zonedDay(new Date(Date.now() + 2 * 86_400_000), "Europe/Berlin");
    const calendar = await listTaskCalendar(f.db, tasksOnly, tenant, taskCalendarQuery.parse({ from: today, to }));
    expect(calendar.tasks.find((task) => task.id === linked)).toEqual({ id: linked, title: "Linked", status: "open", dueAt: expect.any(Date), priority: "none", repeat: "none", campaignId: null, isMilestone: false, projectId: null, projectColor: null });
  });
  it("refuses a CRM link from a writer without CRM read", async () => {
    await rejects(createTask(f.db, tasksOnly, tenant, { title: "Sneaky", contactId: person }), 404);
    const task = await createTask(f.db, tasksOnly, tenant, { title: "Mine" });
    await rejects(updateTask(f.db, tasksOnly, tenant, task.id, { version: task.version, companyId: organization }), 404);
    // Editing other fields of a task that already carries links is fine.
    const current = await getTask(f.db, tasksOnly, tenant, linked);
    await expect(updateTask(f.db, tasksOnly, tenant, linked, { version: current.version, priority: "high" })).resolves.toMatchObject({ id: linked });
  });
  it("checks CRM and Tasks against the role token, never an Office collaborator's effective admin role (docs links, inbox follow-ups)", async () => {
    const seen = await withTenant(f.db, office, tenant, "docs:read", async (_tx, _tenant, role, access) => ({ role, access }));
    expect(seen).toEqual({ role: "admin", access: "collaborator;office=manage" });
    expect([can(seen.role, "contacts:read"), can(seen.role, "tasks:read")]).toEqual([true, true]);
    expect([can(seen.access, "contacts:read"), can(seen.access, "tasks:read")]).toEqual([false, false]);
  });
});

describe("calendar", () => {
  it("returns my due tasks in range by default, all with scope=all, scoped to a project", async () => {
    const cal = await createTaskProject(f.db, owner, tenant, { name: "Calendar", color: "accent-support-3" });
    const inRange = new Date(Date.now() + 5 * 86_400_000).toISOString();
    await createTask(f.db, owner, tenant, { title: "Mine in range", dueAt: inRange, assigneeUserId: owner, projectId: cal.id });
    await createTask(f.db, owner, tenant, { title: "Theirs in range", dueAt: inRange, assigneeUserId: member, projectId: cal.id });
    await createTask(f.db, owner, tenant, { title: "Mine far", dueAt: new Date(Date.now() + 90 * 86_400_000).toISOString(), assigneeUserId: owner, projectId: cal.id });
    const range = { from: zonedDay(new Date(), "Europe/Berlin"), to: zonedDay(new Date(Date.now() + 30 * 86_400_000), "Europe/Berlin"), project: cal.id };
    expect((await listTaskCalendar(f.db, owner, tenant, taskCalendarQuery.parse(range))).tasks.map((task) => [task.title, task.projectColor])).toEqual([["Mine in range", "accent-support-3"]]);
    expect((await listTaskCalendar(f.db, owner, tenant, taskCalendarQuery.parse({ ...range, scope: "all" }))).tasks.map((task) => task.title).sort()).toEqual(["Mine in range", "Theirs in range"]);
    await rejects(listTaskCalendar(f.db, office, tenant, taskCalendarQuery.parse(range)), 403);
  });
});

describe("routes", () => {
  it("serves projects, board, calendar and move with the same rules", async () => {
    const created = await call(newProjectRoute, member, `/api/workspaces/${tenant}/crm/task-projects`, { tenantId: tenant }, { name: "From the route" }, "POST");
    expect(created).toMatchObject({ status: 201, body: { id: expect.any(String), version: 1 } });
    expect((await call(newProjectRoute, viewer, `/api/workspaces/${tenant}/crm/task-projects`, { tenantId: tenant }, { name: "No" }, "POST")).status).toBe(403);
    expect((await call(newProjectRoute, member, `/api/workspaces/${tenant}/crm/task-projects`, { tenantId: tenant }, { name: "" }, "POST")).status).toBe(400);
    const listed = await call(projectsRoute, viewer, `/api/workspaces/${tenant}/crm/task-projects`, { tenantId: tenant });
    expect(listed.status).toBe(200);
    expect(listed.body.projects.map((p: { name: string }) => p.name)).toContain("From the route");
    expect((await call(projectsRoute, office, `/api/workspaces/${tenant}/crm/task-projects`, { tenantId: tenant })).status).toBe(403);
    expect((await call(projectsRoute, viewer, `/api/workspaces/${tenant}/crm/task-projects?archived=maybe`, { tenantId: tenant })).status).toBe(400);
    const renamed = await call(projectRoute, member, `/api/workspaces/${tenant}/crm/task-projects/${created.body.id}`, { tenantId: tenant, projectId: created.body.id }, { name: "Renamed", version: 1 }, "PATCH");
    expect(renamed).toMatchObject({ status: 200, body: { version: 2 } });
    expect((await call(projectRoute, member, `/api/workspaces/${tenant}/crm/task-projects/${created.body.id}`, { tenantId: tenant, projectId: created.body.id }, { name: "Again", version: 1 }, "PATCH")).status).toBe(409);

    const task = await call(createRoute, member, `/api/workspaces/${tenant}/crm/tasks`, { tenantId: tenant }, { title: "Route task", projectId: created.body.id, subtasks: ["One"] }, "POST");
    expect(task.status).toBe(201);
    expect((await call(taskRoute, viewer, `/api/workspaces/${tenant}/crm/tasks/${task.body.id}`, { tenantId: tenant, taskId: task.body.id })).body).toMatchObject({ subtasks: [{ title: "One", done: false }] });
    const patched = await call(patchRoute, member, `/api/workspaces/${tenant}/crm/tasks/${task.body.id}`, { tenantId: tenant, taskId: task.body.id }, { status: "in_progress", version: task.body.version }, "PATCH");
    expect(patched).toMatchObject({ status: 200, body: { version: task.body.version + 1 } });
    const board = await call(boardRoute, viewer, `/api/workspaces/${tenant}/crm/tasks/board?project=${created.body.id}&assignee=any`, { tenantId: tenant });
    expect(board.status).toBe(200);
    expect(board.body.columns.map((column: { status: string; total: number }) => [column.status, column.total])).toEqual([["open", 0], ["in_progress", 1], ["done", 0]]);
    expect((await call(boardRoute, viewer, `/api/workspaces/${tenant}/crm/tasks/board?donePage=0`, { tenantId: tenant })).status).toBe(400);
    expect((await call(boardRoute, office, `/api/workspaces/${tenant}/crm/tasks/board`, { tenantId: tenant })).status).toBe(403);
    const moved = await call(moveRoute, member, `/api/workspaces/${tenant}/crm/tasks/${task.body.id}/move`, { tenantId: tenant, taskId: task.body.id }, { status: "done", version: patched.body.version }, "POST");
    expect(moved).toMatchObject({ status: 200, body: { version: patched.body.version + 1 } });
    expect((await call(moveRoute, member, `/api/workspaces/${tenant}/crm/tasks/${task.body.id}/move`, { tenantId: tenant, taskId: task.body.id }, { status: "open", version: patched.body.version }, "POST")).status).toBe(409);
    expect((await call(moveRoute, viewer, `/api/workspaces/${tenant}/crm/tasks/${task.body.id}/move`, { tenantId: tenant, taskId: task.body.id }, { status: "open", version: moved.body.version }, "POST")).status).toBe(403);
    expect((await call(moveRoute, member, `/api/workspaces/${tenant}/crm/tasks/${task.body.id}/move`, { tenantId: tenant, taskId: task.body.id }, { status: "blocked", version: moved.body.version }, "POST")).status).toBe(400);
    const today = zonedDay(new Date(), "Europe/Berlin");
    expect((await call(calendarRoute, member, `/api/workspaces/${tenant}/crm/tasks/calendar?from=${today}&to=${today}`, { tenantId: tenant })).status).toBe(200);
    expect((await call(calendarRoute, member, `/api/workspaces/${tenant}/crm/tasks/calendar?from=2026-01-01&to=2026-03-31`, { tenantId: tenant })).status).toBe(400);
    expect((await call(listRoute, member, `/api/workspaces/${tenant}/crm/tasks?status=in_progress&project=none`, { tenantId: tenant })).status).toBe(200);
    expect((await call(listRoute, outsider, `/api/workspaces/${tenant}/crm/tasks`, { tenantId: tenant })).status).toBe(403);
  });
});
