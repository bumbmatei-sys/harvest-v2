import { checkCapacity, meterRoom } from "./plans";
import { and, asc, count, eq, isNull, max, ne, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { auditLogs, taskProjects, campaignDrafts, crmTasks, campaigns, users } from "../db/schema";
import { uuidInput } from "../lib/contact-input";
import { departmentKeys } from "../lib/campaign-wizard";
import {
  boardKeys, MAX_MILESTONES_PER_CAMPAIGN, MAX_TASKS_PER_CAMPAIGN, MAX_TASKS_PER_COLUMN, milestoneCreateInput, milestoneUpdateInput, progressOf, taskCreateInput,
  taskStatuses, taskUpdateInput, versionInput, type BoardKey, type TaskStatus,
} from "../lib/campaign-boards";
import { message, type MessageKey } from "../i18n/messages";
import { lockBoards } from "./board-lock";
import { AccessError } from "./permissions";
import { ministryTimeZone } from "./ministry-time-zone";
import { zonedEndOfDay, zonedIsoDate } from "../lib/time-zone";
import { withTenant } from "./tenancy";

export type BoardTask = {
  id: string; board: BoardKey; status: TaskStatus; position: number; title: string; notes: string; assigneeId: string | null; assigneeName: string | null;
  dueDate: string | null; milestoneId: string | null; completedAt: string | null; version: number; createdAt: string; updatedAt: string;
};
export type BoardMilestone = { id: string; board: BoardKey | null; title: string; dueDate: string | null; reached: boolean; reachedAt: string | null; version: number; tasks: number; tasksDone: number };
/** `assignees`: the people a task can be given to (they can write campaigns here), by name only; empty for someone who cannot change the boards. */
export type CampaignBoardsView = { writable: boolean; boards: { key: BoardKey; tasks: BoardTask[] }[]; milestones: BoardMilestone[]; assignees: { id: string; name: string }[] };
export type CampaignWorkSummary = { tasks: { total: number; done: number; inProgress: number; overdue: number }; milestones: { total: number; reached: number }; progress: number | null };

const writers = ["owner", "admin", "member"];
const statusOrder = (status: string) => taskStatuses.indexOf(status as TaskStatus);

/**
 * The live campaign and the boards it may have: the campaign-wide board, then each department its finished draft included, in the PRD's order. A campaign
 * made without the wizard has only the campaign-wide board. An archived or unknown campaign is not found.
 */
async function campaignBoardsOf(tx: Transaction, tenantId: string, campaignId: string) {
  const [campaign] = await tx.select({ archivedAt: campaigns.archivedAt }).from(campaigns).where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, campaignId)));
  if (!campaign || campaign.archivedAt) throw new AccessError(404, message("Campaigns.notFound"));
  const [draft] = await tx.select({ departments: campaignDrafts.departments }).from(campaignDrafts)
    .where(and(eq(campaignDrafts.tenantId, tenantId), eq(campaignDrafts.campaignId, campaignId)));
  const included = draft?.departments ?? [];
  return ["general", ...departmentKeys.filter((key) => included.includes(key))] as BoardKey[];
}

const sharedStatus = (s: TaskStatus) => s === "todo" ? "open" : s;
// A board date is a whole day of the ministry's: stored as its last minute there, so it turns overdue when the day ends and reads back as the same day.
// Days are worked out here, never by name in the database, which may not know every zone name the runtime does.
const dueAt = (day: string | null | undefined, timeZone: string) => day ? zonedEndOfDay(day, timeZone) : null;
const dueDay = (at: Date | null, timeZone: string) => at ? zonedIsoDate(at, timeZone) : null;
const activeWork = (milestone: boolean) => and(eq(crmTasks.isMilestone, milestone), isNull(crmTasks.archivedAt));

/** The label the app shows for a board: "Whole campaign" for the campaign-wide board, otherwise the department's name. */
const boardLabel = (key: string) => key === "general" ? message("CampaignBoards.general") : message(`CampaignWizard.departments.${key}` as MessageKey);
/** "<campaign> · <label>" within the project name limit (80 characters, task_project_name): the label stays whole, the campaign name is shortened. */
const projectName = (campaign: string, label: string) => `${campaign.trim().slice(0, Math.max(0, 77 - label.length)).trim()} · ${label}`;

/**
 * Creates the campaign's department projects. Activation is the capacity event (setCampaignStatus), so this is never refused: a grandfathered
 * ministry over its project limit can still finish a campaign's draft or open a board. A department adds no active campaign.
 */
export async function provisionDepartments(tx: Transaction, tenantId: string, campaignId: string, createdBy: string, keys: string[]) {
  if (!keys.length) return;
  const [campaign] = await tx.select({ name: campaigns.name }).from(campaigns).where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, campaignId)));
  if (!campaign) throw new AccessError(404, message("Campaigns.notFound"));
  await tx.insert(taskProjects).values(keys.map((department, position) => ({
    tenantId, campaignId, department, createdBy, position,
    name: projectName(campaign.name, boardLabel(department)),
  }))).onConflictDoNothing({ target: [taskProjects.tenantId, taskProjects.campaignId, taskProjects.department] });
}

/**
 * The starter milestones and tasks ticked in the wizard, made by the finish that won (so once). Each goes on its department's board; tasks count
 * against the ministry's task limit like any other, milestones do not. Tasks past the limit are left out: a starter never fails the project.
 */
export async function addStarters(tx: Transaction, tenantId: string, campaignId: string, userId: string, items: readonly { title: string; department: string; milestone?: boolean; daysBefore: number }[], startDate: string | null) {
  if (!items.length) return;
  const boards = new Map((await tx.select({ id: taskProjects.id, department: taskProjects.department }).from(taskProjects)
    .where(and(eq(taskProjects.tenantId, tenantId), eq(taskProjects.campaignId, campaignId)))).map((board) => [board.department, board.id]));
  const zone = await ministryTimeZone(tx, tenantId);
  let room = items.some((item) => !item.milestone) ? await meterRoom(tx, tenantId, "tasks", true) ?? Infinity : 0;
  const fitting = items.filter((item) => item.milestone || room-- > 0);
  if (!fitting.length) return;
  const due = (days: number) => startDate ? dueAt(new Date(Date.parse(`${startDate}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10), zone) : null;
  const positions = new Map<string, number>();
  await tx.insert(crmTasks).values(fitting.map((item) => {
    const position = positions.get(item.department) ?? 0;
    if (!item.milestone) positions.set(item.department, position + 1);
    return { tenantId, campaignId, projectId: boards.get(item.department) ?? null, title: item.title, isMilestone: !!item.milestone, boardPosition: item.milestone ? 0 : position, dueAt: due(item.daysBefore), createdBy: userId };
  }));
}

async function boardId(tx: Transaction, tenantId: string, campaignId: string, userId: string, allowed: BoardKey[], key: BoardKey) {
  if (!allowed.includes(key)) throw new AccessError(400, message("CampaignBoards.boardUnavailable"));
  const find = () => tx.select({ id: taskProjects.id }).from(taskProjects)
    .where(and(eq(taskProjects.tenantId, tenantId), eq(taskProjects.campaignId, campaignId), eq(taskProjects.department, key)));
  const [existing] = await find();
  if (existing) return existing.id;
  await provisionDepartments(tx, tenantId, campaignId, userId, [key]);
  return (await find())[0].id;
}

/** Who can be given a project's task: someone who can write campaigns in this ministry, as the database policy sees them. */
export async function canBeGiven(tx: Transaction, tenantId: string, assigneeId: string) {
  const rows = await tx.execute<{ role: string | null }>(sql`select public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) as role
    from public.workspace_members m where m.tenant_id = ${tenantId} and m.user_id = ${assigneeId}`);
  return writers.includes(rows.rows[0]?.role ?? "");
}
export async function checkAssignee(tx: Transaction, tenantId: string, assigneeId: string) {
  if (!await canBeGiven(tx, tenantId, assigneeId)) throw new AccessError(400, message("CampaignBoards.assigneeIneligible"));
}
async function checkMilestone(tx: Transaction, tenantId: string, campaignId: string, milestoneId: string) {
  const [row] = await tx.select({ id: crmTasks.id }).from(crmTasks)
    .where(and(activeWork(true), eq(crmTasks.tenantId, tenantId), eq(crmTasks.campaignId, campaignId), eq(crmTasks.id, milestoneId)));
  if (!row) throw new AccessError(400, message("CampaignBoards.milestoneUnavailable"));
}
const audit = (tx: Transaction, tenantId: string, userId: string, action: string, target: string, metadata: Record<string, string>) =>
  tx.insert(auditLogs).values({ tenantId, actorId: userId, action, targetId: target, metadata });

/** Puts a task at `index` in its column (the end when omitted) and renumbers that column. Only positions change for the other tasks. */
async function place(tx: Transaction, tenantId: string, board: string, status: TaskStatus, taskId: string, index?: number) {
  const column = await tx.select({ id: crmTasks.id, position: crmTasks.boardPosition }).from(crmTasks)
    .where(and(activeWork(false), eq(crmTasks.tenantId, tenantId), eq(crmTasks.projectId, board), eq(crmTasks.status, sharedStatus(status)), ne(crmTasks.id, taskId)))
    .orderBy(asc(crmTasks.boardPosition), asc(crmTasks.createdAt), asc(crmTasks.id));
  // Done has no limit of its own, so finishing is never refused; the project's limit still bounds it.
  if (status !== "done" && column.length >= MAX_TASKS_PER_COLUMN) throw new AccessError(409, message("CampaignBoards.columnFull"));
  const order = column.map((row) => row.id);
  order.splice(Math.min(index ?? order.length, order.length), 0, taskId);
  const current = new Map(column.map((row) => [row.id, row.position]));
  for (const [position, id] of order.entries()) {
    if (id !== taskId && current.get(id) === position) continue;
    await tx.update(crmTasks).set({ boardPosition: position }).where(and(activeWork(false), eq(crmTasks.tenantId, tenantId), eq(crmTasks.id, id)));
  }
}

async function viewOf(tx: Transaction, tenantId: string, campaignId: string, writable: boolean): Promise<CampaignBoardsView> {
  const timeZone = await ministryTimeZone(tx, tenantId);
  const allowed = await campaignBoardsOf(tx, tenantId, campaignId);
  const boards = await tx.select({ id: taskProjects.id, key: taskProjects.department }).from(taskProjects)
    .where(and(eq(taskProjects.tenantId, tenantId), eq(taskProjects.campaignId, campaignId)));
  const keyOf = new Map(boards.map((board) => [board.id, board.key as BoardKey]));
  const tasks = await tx.select({
    id: crmTasks.id, boardId: crmTasks.projectId, status: crmTasks.status, position: crmTasks.boardPosition, title: crmTasks.title,
    notes: crmTasks.body, assigneeId: crmTasks.assigneeUserId, assigneeName: users.name, dueAt: crmTasks.dueAt, milestoneId: crmTasks.milestoneId,
    completedAt: crmTasks.completedAt, version: crmTasks.version, createdAt: crmTasks.createdAt, updatedAt: crmTasks.updatedAt,
  }).from(crmTasks).leftJoin(users, eq(users.id, crmTasks.assigneeUserId))
    .where(and(activeWork(false), eq(crmTasks.tenantId, tenantId), eq(crmTasks.campaignId, campaignId)))
    .orderBy(asc(crmTasks.boardPosition), asc(crmTasks.createdAt), asc(crmTasks.id));
  const view = (task: typeof tasks[number]): BoardTask => ({
    id: task.id, board: keyOf.get(task.boardId!) as BoardKey, status: task.status === "open" ? "todo" : task.status, position: task.position, title: task.title, notes: task.notes,
    assigneeId: task.assigneeId, assigneeName: task.assigneeId ? (task.assigneeName?.trim() || null) : null, dueDate: dueDay(task.dueAt, timeZone), milestoneId: task.milestoneId,
    completedAt: task.completedAt?.toISOString() ?? null, version: task.version, createdAt: task.createdAt.toISOString(), updatedAt: task.updatedAt.toISOString(),
  });
  const all = tasks.map(view).sort((a, b) => statusOrder(a.status) - statusOrder(b.status));
  const keys = boardKeys.filter((key) => allowed.includes(key) || boards.some((board) => board.key === key));
  const milestones = await tx.select().from(crmTasks).where(and(activeWork(true), eq(crmTasks.tenantId, tenantId), eq(crmTasks.campaignId, campaignId)))
    .orderBy(sql`${crmTasks.dueAt} asc nulls last`, asc(crmTasks.createdAt), asc(crmTasks.id));
  const assignees = writable ? (await tx.execute<{ id: string; name: string }>(sql`select m.user_id as id, u.name from public.workspace_members m join public.users u on u.id = m.user_id
    where m.tenant_id = ${tenantId} and public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) in ('owner', 'admin', 'member') order by u.name, m.user_id`)).rows
    .map((row) => ({ id: row.id, name: row.name.trim() })) : [];
  return {
    writable, assignees,
    boards: keys.map((key) => ({ key, tasks: all.filter((task) => task.board === key) })),
    milestones: milestones.map((row) => {
      const linked = all.filter((task) => task.milestoneId === row.id);
      return { id: row.id, board: row.projectId ? keyOf.get(row.projectId) ?? null : null, title: row.title, dueDate: dueDay(row.dueAt, timeZone), reached: row.completedAt !== null,
        reachedAt: row.completedAt?.toISOString() ?? null, version: row.version, tasks: linked.length, tasksDone: linked.filter((task) => task.status === "done").length };
    }),
  };
}

/**
 * A campaign's boards, tasks and milestones (founder approval, 26 Nov). Everyone who can read campaigns in the ministry reads them; `writable` says
 * whether this person can change them. Assignees are shown by name only, never by email. Nothing here reads a CRM contact or sends anything.
 */
export function getCampaignBoards(db: Database, userId: string, workspace: string, campaign: string) {
  const id = uuidInput.parse(campaign);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", (tx, tenantId, role) => viewOf(tx, tenantId, id, writers.includes(role)));
}

export function createCampaignTask(db: Database, userId: string, workspace: string, campaign: string, raw: unknown) {
  const id = uuidInput.parse(campaign), input = taskCreateInput.parse(raw);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", async (tx, tenantId) => {
    const allowed = await campaignBoardsOf(tx, tenantId, id);
    const [{ total }] = await tx.select({ total: count() }).from(crmTasks).where(and(activeWork(false), eq(crmTasks.tenantId, tenantId), eq(crmTasks.campaignId, id)));
    if (total >= MAX_TASKS_PER_CAMPAIGN) throw new AccessError(409, message("CampaignBoards.tooManyTasks"));
    if (input.assigneeId) await checkAssignee(tx, tenantId, input.assigneeId);
    if (input.milestoneId) await checkMilestone(tx, tenantId, id, input.milestoneId);
    const board = await boardId(tx, tenantId, id, userId, allowed, input.board);
    const [{ last }] = await tx.select({ last: max(crmTasks.boardPosition) }).from(crmTasks)
      .where(and(activeWork(false), eq(crmTasks.tenantId, tenantId), eq(crmTasks.projectId, board), eq(crmTasks.status, sharedStatus(input.status))));
    const [{ inColumn }] = await tx.select({ inColumn: count() }).from(crmTasks)
      .where(and(activeWork(false), eq(crmTasks.tenantId, tenantId), eq(crmTasks.projectId, board), eq(crmTasks.status, sharedStatus(input.status))));
    if (input.status !== "done" && inColumn >= MAX_TASKS_PER_COLUMN) throw new AccessError(409, message("CampaignBoards.columnFull"));
    const done = input.status === "done", now = new Date();
    await checkCapacity(tx, tenantId, "tasks", 1);
    const [task] = await tx.insert(crmTasks).values({
      tenantId, campaignId: id, projectId: board, title: input.title, body: input.notes, status: sharedStatus(input.status), boardPosition: last === null ? 0 : last + 1,
      assigneeUserId: input.assigneeId, dueAt: dueAt(input.dueDate, await ministryTimeZone(tx, tenantId)), milestoneId: input.milestoneId, completedAt: done ? now : null, completedBy: done ? userId : null, createdBy: userId,
    }).returning({ id: crmTasks.id });
    await audit(tx, tenantId, userId, "campaign.task.create", task.id, { campaign: id, board: input.board });
    return { id: task.id, ...(await viewOf(tx, tenantId, id, true)) };
  });
}

export function updateCampaignTask(db: Database, userId: string, workspace: string, campaign: string, task: string, raw: unknown) {
  const id = uuidInput.parse(campaign), taskId = uuidInput.parse(task), input = taskUpdateInput.parse(raw);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", async (tx, tenantId) => {
    const allowed = await campaignBoardsOf(tx, tenantId, id);
    const [current] = await tx.select().from(crmTasks).where(and(activeWork(false), eq(crmTasks.tenantId, tenantId), eq(crmTasks.campaignId, id), eq(crmTasks.id, taskId)));
    if (!current) throw new AccessError(404, message("CampaignBoards.taskNotFound"));
    if (current.version !== input.version) throw new AccessError(409, message("CampaignBoards.versionConflict"));
    if (input.assigneeId && input.assigneeId !== current.assigneeUserId) await checkAssignee(tx, tenantId, input.assigneeId);
    if (input.milestoneId && input.milestoneId !== current.milestoneId) await checkMilestone(tx, tenantId, id, input.milestoneId);
    const board = input.board ? await boardId(tx, tenantId, id, userId, allowed, input.board) : current.projectId!;
    const status = input.status ?? (current.status === "open" ? "todo" : current.status);
    const moved = board !== current.projectId || sharedStatus(status) !== current.status;
    // Before the task row is written (lockBoards); the version check below refuses a task someone else has moved meanwhile.
    if (moved || input.position !== undefined) await lockBoards(tx, current.projectId!, board);
    const completion = sharedStatus(status) === current.status ? {} : status === "done" ? { completedAt: new Date() } : { completedAt: null };
    const [row] = await tx.update(crmTasks).set({
      projectId: board, status: sharedStatus(status), ...completion,
      ...(input.title !== undefined ? { title: input.title } : {}), ...(input.notes !== undefined ? { body: input.notes } : {}),
      ...(input.assigneeId !== undefined ? { assigneeUserId: input.assigneeId } : {}), ...(input.dueDate !== undefined ? { dueAt: dueAt(input.dueDate, await ministryTimeZone(tx, tenantId)) } : {}),
      ...(input.milestoneId !== undefined ? { milestoneId: input.milestoneId } : {}),
      version: current.version + 1, updatedAt: new Date(),
    }).where(and(activeWork(false), eq(crmTasks.tenantId, tenantId), eq(crmTasks.id, taskId), eq(crmTasks.version, input.version))).returning({ id: crmTasks.id });
    if (!row) throw new AccessError(409, message("CampaignBoards.versionConflict"));
    if (moved || input.position !== undefined) await place(tx, tenantId, board, status, taskId, input.position);
    const changed = Object.keys(input).filter((key) => key !== "version").sort().join(",");
    await audit(tx, tenantId, userId, "campaign.task.update", taskId, { campaign: id, fields: changed, ...(moved ? { status } : {}) });
    return viewOf(tx, tenantId, id, true);
  });
}

export function deleteCampaignTask(db: Database, userId: string, workspace: string, campaign: string, task: string, raw: unknown) {
  const id = uuidInput.parse(campaign), taskId = uuidInput.parse(task), { version } = versionInput.parse(raw);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", async (tx, tenantId) => {
    await campaignBoardsOf(tx, tenantId, id);
    const [current] = await tx.select({ version: crmTasks.version }).from(crmTasks)
      .where(and(activeWork(false), eq(crmTasks.tenantId, tenantId), eq(crmTasks.campaignId, id), eq(crmTasks.id, taskId)));
    if (!current) throw new AccessError(404, message("CampaignBoards.taskNotFound"));
    const [row] = await tx.update(crmTasks).set({ archivedAt: new Date(), updatedAt: new Date(), version: version + 1 }).where(and(activeWork(false), eq(crmTasks.tenantId, tenantId), eq(crmTasks.id, taskId), eq(crmTasks.version, version))).returning({ id: crmTasks.id });
    if (!row) throw new AccessError(409, message("CampaignBoards.versionConflict"));
    await audit(tx, tenantId, userId, "campaign.task.delete", taskId, { campaign: id });
    return viewOf(tx, tenantId, id, true);
  });
}

export function createCampaignMilestone(db: Database, userId: string, workspace: string, campaign: string, raw: unknown) {
  const id = uuidInput.parse(campaign), input = milestoneCreateInput.parse(raw);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", async (tx, tenantId) => {
    const allowed = await campaignBoardsOf(tx, tenantId, id);
    const [{ total }] = await tx.select({ total: count() }).from(crmTasks).where(and(activeWork(true), eq(crmTasks.tenantId, tenantId), eq(crmTasks.campaignId, id)));
    if (total >= MAX_MILESTONES_PER_CAMPAIGN) throw new AccessError(409, message("CampaignBoards.tooManyMilestones"));
    const board = input.board ? await boardId(tx, tenantId, id, userId, allowed, input.board) : null;
    // A milestone is not a task: the tasks meter does not count it (migration 0248), so creating one is never refused.
    const [row] = await tx.insert(crmTasks).values({ isMilestone: true, tenantId, campaignId: id, projectId: board, title: input.title, dueAt: dueAt(input.dueDate, await ministryTimeZone(tx, tenantId)), createdBy: userId })
      .returning({ id: crmTasks.id });
    await audit(tx, tenantId, userId, "campaign.milestone.create", row.id, { campaign: id, board: input.board ?? "campaign" });
    return { id: row.id, ...(await viewOf(tx, tenantId, id, true)) };
  });
}

export function updateCampaignMilestone(db: Database, userId: string, workspace: string, campaign: string, milestone: string, raw: unknown) {
  const id = uuidInput.parse(campaign), milestoneId = uuidInput.parse(milestone), input = milestoneUpdateInput.parse(raw);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", async (tx, tenantId) => {
    const allowed = await campaignBoardsOf(tx, tenantId, id);
    const [current] = await tx.select().from(crmTasks)
      .where(and(activeWork(true), eq(crmTasks.tenantId, tenantId), eq(crmTasks.campaignId, id), eq(crmTasks.id, milestoneId)));
    if (!current) throw new AccessError(404, message("CampaignBoards.milestoneNotFound"));
    if (current.version !== input.version) throw new AccessError(409, message("CampaignBoards.versionConflict"));
    const board = input.board === undefined ? current.projectId : input.board === null ? null : await boardId(tx, tenantId, id, userId, allowed, input.board);
    const reached = input.reached === undefined || input.reached === (current.completedAt !== null) ? {}
      : input.reached ? { status: "done" as const, completedAt: new Date() } : { status: "open" as const, completedAt: null };
    const [row] = await tx.update(crmTasks).set({
      projectId: board, ...reached, ...(input.title !== undefined ? { title: input.title } : {}), ...(input.dueDate !== undefined ? { dueAt: dueAt(input.dueDate, await ministryTimeZone(tx, tenantId)) } : {}),
      version: current.version + 1, updatedAt: new Date(),
    }).where(and(activeWork(true), eq(crmTasks.tenantId, tenantId), eq(crmTasks.id, milestoneId), eq(crmTasks.version, input.version))).returning({ id: crmTasks.id });
    if (!row) throw new AccessError(409, message("CampaignBoards.versionConflict"));
    await audit(tx, tenantId, userId, "campaign.milestone.update", milestoneId, { campaign: id, fields: Object.keys(input).filter((key) => key !== "version").sort().join(",") });
    return viewOf(tx, tenantId, id, true);
  });
}

/** Removes a milestone. Its tasks stay on their boards and simply lose the link. */
export function deleteCampaignMilestone(db: Database, userId: string, workspace: string, campaign: string, milestone: string, raw: unknown) {
  const id = uuidInput.parse(campaign), milestoneId = uuidInput.parse(milestone), { version } = versionInput.parse(raw);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", async (tx, tenantId) => {
    await campaignBoardsOf(tx, tenantId, id);
    const [current] = await tx.select({ version: crmTasks.version }).from(crmTasks)
      .where(and(activeWork(true), eq(crmTasks.tenantId, tenantId), eq(crmTasks.campaignId, id), eq(crmTasks.id, milestoneId)));
    if (!current) throw new AccessError(404, message("CampaignBoards.milestoneNotFound"));
    if (current.version !== version) throw new AccessError(409, message("CampaignBoards.versionConflict"));
    await tx.update(crmTasks).set({ milestoneId: null }).where(and(activeWork(false), eq(crmTasks.tenantId, tenantId), eq(crmTasks.campaignId, id), eq(crmTasks.milestoneId, milestoneId)));
    const [row] = await tx.update(crmTasks).set({ archivedAt: new Date(), updatedAt: new Date(), version: version + 1 }).where(and(activeWork(true), eq(crmTasks.tenantId, tenantId), eq(crmTasks.id, milestoneId), eq(crmTasks.version, version)))
      .returning({ id: crmTasks.id });
    if (!row) throw new AccessError(409, message("CampaignBoards.versionConflict"));
    await audit(tx, tenantId, userId, "campaign.milestone.delete", milestoneId, { campaign: id });
    return viewOf(tx, tenantId, id, true);
  });
}

/** Counts for the campaign dashboard. Overdue: not done and past its due time (a whole-day date: once that day ends in the ministry's zone). Progress is the share of tasks done, null with no tasks. */
export async function workSummaryOf(tx: Transaction, tenantId: string, campaignId: string): Promise<CampaignWorkSummary> {
  const [tasks] = await tx.select({
    total: count(), done: sql<number>`count(*) filter (where ${crmTasks.status} = 'done')`.mapWith(Number),
    inProgress: sql<number>`count(*) filter (where ${crmTasks.status} = 'in_progress')`.mapWith(Number),
    overdue: sql<number>`count(*) filter (where ${crmTasks.status} <> 'done' and ${crmTasks.dueAt} < now())`.mapWith(Number),
  }).from(crmTasks).where(and(activeWork(false), eq(crmTasks.tenantId, tenantId), eq(crmTasks.campaignId, campaignId)));
  const [milestones] = await tx.select({ total: count(), reached: count(crmTasks.completedAt) }).from(crmTasks)
    .where(and(activeWork(true), eq(crmTasks.tenantId, tenantId), eq(crmTasks.campaignId, campaignId)));
  return { tasks, milestones, progress: progressOf(tasks.done, tasks.total) };
}
