import { randomUUID } from "node:crypto";
import { once } from "./once";
import { checkCapacity } from "./plans";
import { message } from "../i18n/messages";
import { and, asc, count, desc, eq, gt, gte, ilike, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { campaignArchiveLock } from "../lib/campaign-wizard";
import { MAX_TASKS_PER_CAMPAIGN, MAX_TASKS_PER_COLUMN } from "../lib/campaign-boards";
import { canBeGiven, checkAssignee } from "./board-assignee";
import { auditLogs, campaigns, companies, contacts, crmNotes, crmNotificationPreferences, notificationMutes, crmNotifications, crmTaskSubtasks, crmTasks, opportunities, taskProjects, users, workspaceMembers } from "../db/schema";
import { uuidInput } from "../lib/contact-input";
import {
  BOARD_COLUMN_LIMIT, BOARD_DONE_PAGE, CALENDAR_LIMIT, RELATED_TASKS_LIMIT, TASK_PAGE_SIZE, boardColumns, nextDueAt, noteInput, notePatch, subtaskList, taskInput, taskInputIn, taskMove, taskPatch, taskPatchIn,
  zonedDay, zonedToInstant, type NoteInput, type NotePatch, type TaskBoardQuery, type TaskCalendarQuery, type TaskInput, type TaskMove, type TaskPatch, type TaskQuery, type TaskRepeat, type TaskStatus, taskUndoCompletion, type TaskUndoCompletion,
} from "../lib/crm-tasks";
import { ministryTimeZone } from "./ministry-time-zone";
import { zonedStartOfDay } from "../lib/time-zone";
import { likePattern } from "./crm-filters";
import { emitCrmEvent } from "./crm-events";
import { lockBoards } from "./board-lock";
import { AccessError, can } from "./permissions";
import { withTenant } from "./tenancy";
import { fundraisingEnabled } from "./fundraising";
import { markGivingRemindersRead, visibleGivingReminders } from "./giving-recurrences";

const missingTask = () => new AccessError(404, message("Errors.thisTaskIsNotAvailable"));
const missingNote = () => new AccessError(404, message("Errors.thisNoteIsNotAvailable"));
const missingRelated = () => new AccessError(404, message("Errors.theRelatedRecordIsNotAvailable"));
const missingProject = () => new AccessError(404, message("Errors.thisProjectIsNotAvailable"));
const archivedProject = () => new AccessError(409, message("Errors.restoreTheProjectToAddTasks"), { reason: "project_archived" });
const notMember = () => new AccessError(400, message("Errors.theAssigneeMustBeAWorkspaceMember"));
const invalidTask = () => new AccessError(400, message("Errors.checkTheTaskDetails"));
// Tasks and notes cannot be added to (or relinked onto) an archived deal; restore it first.
const archivedDeal = () => new AccessError(409, message("Errors.restoreTheDealToAddTasksOrNotes"), { reason: "parent_archived" });
const stale = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { reason: "stale" });
const seriesOpen = () => new AccessError(409, message("Errors.theNextOccurrenceIsOpen"), { reason: "series_open" });
function pgMessage(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  const own = "message" in error && typeof error.message === "string" ? error.message : "";
  const constraint = "constraint" in error && typeof error.constraint === "string" ? ` ${error.constraint}` : "";
  return "cause" in error ? `${own}${constraint} ${pgMessage(error.cause)}` : `${own}${constraint}`;
}
export function guarded(error: unknown): never {
  const text = pgMessage(error);
  if (text.includes("assignee is not a member")) throw notMember();
  if (text.includes("contact is unavailable")) throw missingRelated();
  if (text.includes("deal is archived")) throw archivedDeal();
  if (text.includes("crm_tasks_series_open_idx")) throw seriesOpen();
  throw error;
}

type Relations = { contactId: string | null; companyId: string | null; opportunityId: string | null };
/** Audit metadata carries the related record ids so each record's timeline can find the event. */
function relationMetadata(relations: Relations) {
  return Object.fromEntries(Object.entries(relations).filter(([, value]) => !!value)) as Record<string, string>;
}
/** Validates links and returns display references within an authorized task or note transaction. */
export async function readTaskRelations(tx: Transaction, tenantId: string, relations: Partial<Relations>) {
  const targets: Record<"person" | "organization" | "deal", { id: string; label: string } | null> = {
    person: null, organization: null, deal: null,
  };
  if (relations.contactId) {
    const [row] = await tx.select({ id: contacts.id, label: contacts.name }).from(contacts).where(and(eq(contacts.tenantId, tenantId), eq(contacts.id, relations.contactId), isNull(contacts.erasedAt)));
    if (!row) throw missingRelated();
    targets.person = row;
  }
  if (relations.companyId) {
    const [row] = await tx.select({ id: companies.id, label: companies.name }).from(companies).where(and(eq(companies.tenantId, tenantId), eq(companies.id, relations.companyId)));
    if (!row) throw missingRelated();
    targets.organization = row;
  }
  if (relations.opportunityId) {
    const [row] = await tx.select({ id: opportunities.id, label: opportunities.name, archivedAt: opportunities.archivedAt }).from(opportunities)
      .where(and(eq(opportunities.tenantId, tenantId), eq(opportunities.id, relations.opportunityId))).for("share");
    if (!row) throw missingRelated();
    if (row.archivedAt) throw archivedDeal();
    targets.deal = { id: row.id, label: row.label };
  }
  return targets;
}
/**
 * Linking a task to a CRM record needs CRM read on that kind of record (tasks now sit under Office): a person or organization or deal the
 * writer cannot read is refused as unavailable, before any CRM row is read.
 */
function requireLinkRead(access: string, relations: Partial<Relations>) {
  if ((relations.contactId && !can(access, "contacts:read")) || (relations.companyId && !can(access, "companies:read"))
    || (relations.opportunityId && !can(access, "opportunities:read"))) throw missingRelated();
}
async function checkMember(tx: Transaction, tenantId: string, userId: string | null | undefined) {
  if (!userId) return;
  const [row] = await tx.select({ id: workspaceMembers.userId }).from(workspaceMembers).where(and(eq(workspaceMembers.tenantId, tenantId), eq(workspaceMembers.userId, userId)));
  if (!row) throw notMember();
}
/**
 * An archived project (campaign) is read only: its tasks cannot be added, moved, edited or finished. The shared lock makes an archive wait for this
 * write; it is an advisory lock because row security lets only owners and admins lock the campaign row itself.
 */
async function checkLiveCampaign(tx: Transaction, tenantId: string, campaignId: string | null) {
  if (!campaignId) return;
  await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtextextended(${campaignArchiveLock(campaignId)}, 0))`);
  const [row] = await tx.select({ archivedAt: campaigns.archivedAt }).from(campaigns).where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, campaignId)));
  if (row?.archivedAt) throw new AccessError(409, message("Errors.thisProjectIsArchived"));
}
/** A task can join an active project only; the share lock keeps the project from being archived until this transaction ends. */
async function checkProject(tx: Transaction, tenantId: string, projectId: string | null | undefined) {
  if (!projectId) return null;
  const [row] = await tx.select({ archivedAt: taskProjects.archivedAt, campaignId: taskProjects.campaignId }).from(taskProjects).where(and(eq(taskProjects.tenantId, tenantId), eq(taskProjects.id, projectId))).for("share");
  if (!row) throw missingProject();
  if (row.archivedAt) throw archivedProject();
  await checkLiveCampaign(tx, tenantId, row.campaignId);
  return row.campaignId;
}
/**
 * A project board's limits hold for every screen that adds or moves a task (the board's own are in campaign-boards): the column it lands in, and,
 * for a task that is new to the project, the project as a whole. The Done column has no limit of its own: finishing is never refused.
 */
async function boardFull(tx: Transaction, tenantId: string, campaignId: string, projectId: string, status: TaskStatus, joining: boolean, except?: string) {
  const counted = async (where: ReturnType<typeof and>) => (await tx.select({ n: count() }).from(crmTasks)
    .where(and(eq(crmTasks.tenantId, tenantId), eq(crmTasks.isMilestone, false), isNull(crmTasks.archivedAt), except ? ne(crmTasks.id, except) : undefined, where)))[0]!.n;
  if (joining && await counted(eq(crmTasks.campaignId, campaignId)) >= MAX_TASKS_PER_CAMPAIGN) return "CampaignBoards.tooManyTasks" as const;
  if (status !== "done" && await counted(and(eq(crmTasks.projectId, projectId), eq(crmTasks.status, status))) >= MAX_TASKS_PER_COLUMN) return "CampaignBoards.columnFull" as const;
  return null;
}
async function checkBoardRoom(...args: Parameters<typeof boardFull>) {
  const full = await boardFull(...args);
  if (full) throw new AccessError(409, message(full));
}
/** The next free board position at the end of a project's column (0 for a task without a project). */
async function endOfColumn(tx: Transaction, tenantId: string, projectId: string | null, status: TaskStatus, except?: string) {
  if (!projectId) return 0;
  const [{ last }] = await tx.select({ last: sql<number | null>`max(${crmTasks.boardPosition})` }).from(crmTasks)
    .where(and(eq(crmTasks.tenantId, tenantId), eq(crmTasks.projectId, projectId), eq(crmTasks.status, status), isNull(crmTasks.archivedAt), except ? ne(crmTasks.id, except) : undefined));
  return last === null ? 0 : Number(last) + 1;
}
async function audit(tx: Transaction, tenantId: string, actorId: string, action: string, targetId: string, metadata: Record<string, string> = {}) {
  await tx.insert(auditLogs).values({ tenantId, actorId, action, targetId, metadata });
}
/** Only the assignee is ever notified, and never about their own action. */
async function notifyAssignee(tx: Transaction, tenantId: string, actorId: string, taskId: string, assignee: string | null, automatic = false) {
  if (!assignee || (!automatic && assignee === actorId)) return;
  // A task an automatic step made was assigned by nobody, so its notice names nobody.
  await tx.insert(crmNotifications).values({ tenantId, recipientUserId: assignee, actorUserId: automatic ? null : actorId, kind: "task_assigned", taskId });
}

type TaskRow = typeof crmTasks.$inferSelect;
type SubtaskCounts = { total: number; done: number };
/**
 * Outbox payloads carry ids and small enums only. Task bodies may hold sensitive
 * ministry text, so they are reported as redacted with their length; subtasks as counts.
 */
function taskPayload(task: TaskRow, actorId: string, subtasks?: SubtaskCounts) {
  return {
    taskId: task.id, tenantId: task.tenantId, actorId, version: task.version, status: task.status, priority: task.priority,
    dueAt: task.dueAt ? task.dueAt.toISOString() : null, assigneeId: task.assigneeUserId,
    contactId: task.contactId, companyId: task.companyId, opportunityId: task.opportunityId,
    body: { redacted: true as const, length: task.body.length },
    projectId: task.projectId, repeat: task.repeat, seriesId: task.seriesId, ...(subtasks ? { subtasks } : {}),
  };
}

export function createTask(db: Database, userId: string, workspace: string, data: TaskInput, key?: unknown) {
  const parsed = taskInput.safeParse(data);
  if (!parsed.success) throw invalidTask();
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:write", async (tx, tenantId, _role, access) => {
    // A wall-clock due time is in the ministry's own zone; a time that does not exist there is refused.
    const input = taskInputIn(await ministryTimeZone(tx, tenantId)).safeParse(data);
    if (!input.success) throw invalidTask();
    return once(tx, { tenantId, userId, kind: "crm.task", key, input: parsed.data }, () => createTaskInTenant(tx, userId, tenantId, input.data, access));
  });
}

/** Called with an authorized tenant transaction and tasks:write permission. `access` is the caller's role token (CRM read decides links). */
export async function createTaskInTenant(tx: Transaction, userId: string, tenantId: string, input: ReturnType<typeof taskInput.parse>, access?: string, options: { automatic?: boolean } = {}) {
  const relations = { contactId: input.contactId ?? null, companyId: input.companyId ?? null, opportunityId: input.opportunityId ?? null };
  const repeat = input.repeat ?? "none", status = input.status ?? "open", projectId = input.projectId ?? null;
  if (repeat !== "none" && !input.dueAt) throw invalidTask();
  if (access) requireLinkRead(access, relations);
  await readTaskRelations(tx, tenantId, relations);
  await checkMember(tx, tenantId, input.assigneeUserId);
  const campaign = await checkProject(tx, tenantId, projectId);
  if (campaign && (Object.values(relations).some(Boolean) || (access && !can(access, "campaigns:write")))) throw invalidTask();
  if (campaign) {
    if (input.assigneeUserId) await checkAssignee(tx, tenantId, input.assigneeUserId);
    await checkBoardRoom(tx, tenantId, campaign, projectId!, status, true);
  }
  await checkCapacity(tx, tenantId, "tasks", 1);
  const id = randomUUID();
  const [task] = await tx.insert(crmTasks).values({
    id, tenantId, title: input.title, body: input.body, priority: input.priority, dueAt: input.dueAt ?? null,
    assigneeUserId: input.assigneeUserId ?? null, ...relations, createdBy: userId,
    status, projectId, boardPosition: await endOfColumn(tx, tenantId, projectId, status), repeat, seriesId: repeat === "none" ? null : id,
  }).returning().catch(guarded);
  const titles = input.subtasks ?? [];
  if (titles.length) await tx.insert(crmTaskSubtasks).values(titles.map((title, position) => ({ tenantId, taskId: id, title, position })));
  await audit(tx, tenantId, userId, "task.create", task.id, { ...relationMetadata(relations), ...(projectId ? { projectId } : {}) });
  await notifyAssignee(tx, tenantId, userId, task.id, task.assigneeUserId, options.automatic);
  await emitCrmEvent(tx, tenantId, "crm.task.created", `crm:task:${task.id}:created`, taskPayload(task, userId, titles.length ? { total: titles.length, done: 0 } : undefined));
  return { id: task.id, version: task.version };
}

/**
 * Completing a repeating task, in the completing transaction: the next occurrence with the same title, notes, priority, project, assignee and
 * links, its subtasks copied unticked and the series kept; due on the next repeat day on or after today. An archived deal link or an assignee who
 * left the ministry is not carried forward.
 */
/** What follows a finish, the same from Tasks and from a project's board: a repeating task's next one, or why there is none. */
export async function nextAfterFinish(tx: Transaction, userId: string, tenantId: string, done: TaskRow) {
  if (done.repeat === "none" || !done.dueAt || !done.seriesId) return null;
  const repeat = done.repeat as Exclude<TaskRepeat, "none">;
  let opportunityId = done.opportunityId, assigneeUserId = done.assigneeUserId;
  if (opportunityId) {
    const [deal] = await tx.select({ archivedAt: opportunities.archivedAt }).from(opportunities).where(and(eq(opportunities.tenantId, tenantId), eq(opportunities.id, opportunityId))).for("share");
    if (!deal || deal.archivedAt) opportunityId = null;
  }
  if (assigneeUserId) {
    const [member] = await tx.select({ id: workspaceMembers.userId }).from(workspaceMembers).where(and(eq(workspaceMembers.tenantId, tenantId), eq(workspaceMembers.userId, assigneeUserId)));
    if (!member || (done.campaignId && !await canBeGiven(tx, tenantId, assigneeUserId))) assigneeUserId = null;
  }
  // A full project still takes the finish; it just gets no next one, and the person is told.
  const full = done.campaignId ? await boardFull(tx, tenantId, done.campaignId, done.projectId!, "open", true) : null;
  if (full) return { full: full === "CampaignBoards.columnFull" ? "column" as const : "project" as const };
  // A repeating task's next occurrence is a new record: it needs room under the tasks cap, and a full ministry refuses the completion.
  await checkCapacity(tx, tenantId, "tasks", 1);
  const id = randomUUID();
  const [next] = await tx.insert(crmTasks).values({
    id, tenantId, title: done.title, body: done.body, priority: done.priority, dueAt: nextDueAt(done.dueAt, repeat, new Date(), await ministryTimeZone(tx, tenantId)), assigneeUserId,
    contactId: done.contactId, companyId: done.companyId, opportunityId, createdBy: userId,
    status: "open", projectId: done.projectId, boardPosition: await endOfColumn(tx, tenantId, done.projectId, "open"), repeat, seriesId: done.seriesId,
  }).returning().catch(guarded);
  const subtasks = await tx.select({ title: crmTaskSubtasks.title, position: crmTaskSubtasks.position }).from(crmTaskSubtasks)
    .where(and(eq(crmTaskSubtasks.tenantId, tenantId), eq(crmTaskSubtasks.taskId, done.id))).orderBy(asc(crmTaskSubtasks.position), asc(crmTaskSubtasks.id));
  if (subtasks.length) await tx.insert(crmTaskSubtasks).values(subtasks.map((item, position) => ({ tenantId, taskId: id, title: item.title, position })));
  const relations = relationMetadata({ contactId: next.contactId, companyId: next.companyId, opportunityId: next.opportunityId });
  await audit(tx, tenantId, userId, "task.create", id, { ...relations, ...(next.projectId ? { projectId: next.projectId } : {}), seriesId: done.seriesId, repeatOf: done.id });
  await emitCrmEvent(tx, tenantId, "crm.task.created", `crm:task:${id}:created`, taskPayload(next, userId, subtasks.length ? { total: subtasks.length, done: 0 } : undefined));
  return { id };
}

type SubtaskInput = ReturnType<typeof subtaskList.parse>;
/** Replaces a task's subtasks with `list` (ids for kept rows). Returns null when nothing changed, else counts for the audit row. */
async function replaceSubtasks(tx: Transaction, userId: string, tenantId: string, taskId: string, list: SubtaskInput) {
  const current = await tx.select().from(crmTaskSubtasks).where(and(eq(crmTaskSubtasks.tenantId, tenantId), eq(crmTaskSubtasks.taskId, taskId)))
    .orderBy(asc(crmTaskSubtasks.position), asc(crmTaskSubtasks.id));
  const byId = new Map(current.map((row) => [row.id, row]));
  if (list.some((item) => item.id && !byId.has(item.id))) throw invalidTask();
  const kept = new Set(list.flatMap((item) => (item.id ? [item.id] : [])));
  const removed = current.filter((row) => !kept.has(row.id)).map((row) => row.id);
  let added = 0, changed = removed.length;
  if (removed.length) await tx.delete(crmTaskSubtasks).where(and(eq(crmTaskSubtasks.tenantId, tenantId), eq(crmTaskSubtasks.taskId, taskId), inArray(crmTaskSubtasks.id, removed)));
  const now = new Date();
  for (const [position, item] of list.entries()) {
    const row = item.id ? byId.get(item.id)! : null;
    if (!row) {
      added += 1; changed += 1;
      await tx.insert(crmTaskSubtasks).values({ tenantId, taskId, title: item.title, position, done: item.done, doneAt: item.done ? now : null, doneBy: item.done ? userId : null });
      continue;
    }
    if (row.title === item.title && row.done === item.done && row.position === position) continue;
    changed += 1;
    await tx.update(crmTaskSubtasks).set({
      title: item.title, position, done: item.done,
      ...(row.done === item.done ? {} : { doneAt: item.done ? now : null, doneBy: item.done ? userId : null }),
    }).where(and(eq(crmTaskSubtasks.tenantId, tenantId), eq(crmTaskSubtasks.id, row.id)));
  }
  if (!changed) return null;
  return { total: list.length, done: list.filter((item) => item.done).length, added, removed: removed.length };
}

type Change = Omit<ReturnType<typeof taskPatch.parse>, "version" | "archived" | "subtasks">;
/**
 * The one write path for a task: edit, complete, reopen, move between columns, reassign, re-link, re-project, repeat, subtasks or archive, under
 * its version. Each kind of change writes its own audit action and outbox event in this transaction. `position` places a project task in its
 * column (the board move); otherwise a task that changes column or project goes to the end of its new column.
 */
async function applyTaskChange(tx: Transaction, userId: string, tenantId: string, access: string, id: string, version: number,
  input: Change, archived: boolean | undefined, subtasks: SubtaskInput | undefined, position?: number, /** Undo of a finish puts the task back where it was, full or not. */ undoing = false) {
  const [current] = await tx.select().from(crmTasks).where(and(eq(crmTasks.tenantId, tenantId), eq(crmTasks.id, id))).for("update");
  if (!current) throw missingTask();
  await checkLiveCampaign(tx, tenantId, current.campaignId);
  if (current.version !== version) throw stale();
  const same = (key: keyof Change) => key === "dueAt" ? (input.dueAt?.getTime() ?? null) === (current.dueAt?.getTime() ?? null) : input[key] === current[key as keyof TaskRow];
  const keys = ["title", "body", "priority", "dueAt", "assigneeUserId", "status", "contactId", "companyId", "opportunityId", "projectId", "repeat"] as const;
  const changed = keys.filter((key) => input[key] !== undefined && !same(key));
  const archive = archived === undefined ? null : archived && !current.archivedAt ? "archive" : !archived && current.archivedAt ? "restore" : null;
  const status = changed.includes("status") ? input.status! : current.status;
  const projectId = changed.includes("projectId") ? input.projectId ?? null : current.projectId;
  const repeat = changed.includes("repeat") ? input.repeat! : current.repeat;
  const dueAt = changed.includes("dueAt") ? input.dueAt ?? null : current.dueAt;
  if (repeat !== "none" && !dueAt) throw invalidTask();
  const relationKeys = changed.filter((key) => key === "contactId" || key === "companyId" || key === "opportunityId");
  const relationInput = Object.fromEntries(relationKeys.map((key) => [key, input[key]]));
  requireLinkRead(access, relationInput);
  await readTaskRelations(tx, tenantId, relationInput);
  if (changed.includes("assigneeUserId")) await checkMember(tx, tenantId, input.assigneeUserId);
  const targetCampaign = changed.includes("projectId") ? await checkProject(tx, tenantId, projectId) : current.campaignId;
  if (current.campaignId && targetCampaign !== current.campaignId) throw invalidTask();
  if (targetCampaign && (!can(access, "campaigns:write") || relationKeys.some(key => input[key])
    || current.contactId || current.companyId || current.opportunityId)) throw invalidTask();
  // Bringing a task back takes room like making one.
  if (archive === "restore" && !current.isMilestone) await checkCapacity(tx, tenantId, "tasks", 1);
  if (archive === "archive" && current.isMilestone) {
    await tx.update(crmTasks).set({ milestoneId: null }).where(and(eq(crmTasks.tenantId, tenantId), eq(crmTasks.milestoneId, id)));
  }
  const subtaskChange = subtasks ? await replaceSubtasks(tx, userId, tenantId, id, subtasks) : null;
  const moved = changed.includes("status") || changed.includes("projectId");
  if (targetCampaign) {
    const joining = !current.campaignId, assignee = changed.includes("assigneeUserId") ? input.assigneeUserId : current.assigneeUserId;
    if (assignee && (joining || changed.includes("assigneeUserId"))) await checkAssignee(tx, tenantId, assignee);
    const shown = archive ? archive === "restore" : !current.archivedAt;
    if (!undoing && shown && !current.isMilestone && (joining || moved || archive === "restore")) await checkBoardRoom(tx, tenantId, targetCampaign, projectId!, status, joining || archive === "restore", id);
  }
  const boardPosition = position !== undefined ? position : moved ? await endOfColumn(tx, tenantId, projectId, status, id) : current.boardPosition;
  const repositioned = boardPosition !== current.boardPosition;
  if (!changed.length && !archive && !subtaskChange && !repositioned) return { id, version: current.version };
  const completing = changed.includes("status") && status === "done" && current.status !== "done";
  const reopening = changed.includes("status") && current.status === "done" && status !== "done";
  const [row] = await tx.update(crmTasks).set({
    ...Object.fromEntries(changed.map((key) => [key, input[key]])),
    ...(completing ? { completedAt: new Date() } : reopening ? { completedAt: null } : {}),
    ...(archive ? { archivedAt: archive === "archive" ? new Date() : null } : {}),
    ...(repeat !== "none" && !current.seriesId ? { seriesId: id } : {}),
    boardPosition, updatedAt: new Date(), version: sql`${crmTasks.version} + 1`,
  }).where(and(eq(crmTasks.tenantId, tenantId), eq(crmTasks.id, id), eq(crmTasks.version, version))).returning().catch(guarded);
  if (!row) throw stale();
  const counts = subtaskChange ? { total: subtaskChange.total, done: subtaskChange.done } : undefined;
  const relations = relationMetadata({ contactId: row.contactId, companyId: row.companyId, opportunityId: row.opportunityId });
  const key = (event: string) => `crm:task:${id}:v${row.version}:${event}`;
  let next: Awaited<ReturnType<typeof nextAfterFinish>> = null;
  if (completing || reopening) {
    await audit(tx, tenantId, userId, completing ? "task.complete" : "task.reopen", id, relations);
    if (completing) await emitCrmEvent(tx, tenantId, "crm.task.completed", key("completed"), taskPayload(row, userId, counts));
    // Archiving an occurrence never creates the next one; completing an archived one does not either.
    if (completing && !row.archivedAt) next = await nextAfterFinish(tx, userId, tenantId, row);
  }
  if (changed.includes("assigneeUserId")) {
    await audit(tx, tenantId, userId, "task.reassign", id, { ...relations, ...(row.assigneeUserId ? { toUserId: row.assigneeUserId } : {}), ...(current.assigneeUserId ? { fromUserId: current.assigneeUserId } : {}) });
    await notifyAssignee(tx, tenantId, userId, id, row.assigneeUserId);
    await emitCrmEvent(tx, tenantId, "crm.task.reassigned", key("reassigned"), { ...taskPayload(row, userId, counts), previousAssigneeId: current.assigneeUserId });
  }
  if (subtaskChange) {
    await audit(tx, tenantId, userId, "task.subtasks", id, { total: String(subtaskChange.total), done: String(subtaskChange.done), added: String(subtaskChange.added), removed: String(subtaskChange.removed) });
  }
  // Moving between To do and In progress (no completion either way) is an ordinary field change.
  const other = changed.filter((item) => item !== "assigneeUserId" && (item !== "status" || (!completing && !reopening)));
  if (other.length || archive || (repositioned && !moved)) {
    const fields = [...other, ...(repositioned && !moved ? ["boardPosition"] : [])];
    await audit(tx, tenantId, userId, archive === "archive" ? "task.archive" : archive === "restore" ? "task.restore" : "task.update", id, { ...relations, ...(fields.length ? { fields: fields.join(",") } : {}) });
  }
  if (other.length || archive || reopening || subtaskChange || (repositioned && !moved)) {
    const fields = [...other.filter((item) => item !== "status"), ...(changed.includes("status") && !completing ? ["status"] : []), ...(archive ? ["archived"] : []),
      ...(subtaskChange ? ["subtasks"] : []), ...(repositioned && !moved ? ["boardPosition"] : [])];
    await emitCrmEvent(tx, tenantId, "crm.task.updated", key("updated"), { ...taskPayload(row, userId, counts), fields: fields.join(",") });
  }
  return { id, version: row.version, ...(next && "id" in next ? { nextTaskId: next.id } : {}), ...(next && "full" in next ? { noNext: next.full } : {}) };
}

/**
 * Edit, complete, reopen, reassign, re-link, re-project, repeat, subtasks (full list) or archive a task under its version.
 */
export function updateTask(db: Database, userId: string, workspace: string, task: string, data: TaskPatch) {
  const id = uuidInput.parse(task);
  const parsed = taskPatch.safeParse(data);
  if (!parsed.success) throw invalidTask();
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:write", async (tx, tenantId, _role, access) => {
    const zoned = taskPatchIn(await ministryTimeZone(tx, tenantId)).safeParse(data);
    if (!zoned.success) throw invalidTask();
    const { version, archived, subtasks, ...input } = zoned.data;
    return applyTaskChange(tx, userId, tenantId, access, id, version, input, archived, subtasks);
  });
}

/**
 * Undo of a completion, in one transaction: the next occurrence a repeating task made is deleted (archived) and the task goes back to the status
 * it had. The series allows one open task, so the order is that; a refusal of either change rolls both back. A next occurrence that someone has
 * changed, completed or deleted since is left alone and the Undo is refused.
 */
export function undoCompletion(db: Database, userId: string, workspace: string, task: string, data: TaskUndoCompletion) {
  const id = uuidInput.parse(task);
  const parsed = taskUndoCompletion.safeParse(data);
  if (!parsed.success) throw invalidTask();
  const { status, version, nextTaskId } = parsed.data;
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:write", async (tx, tenantId, _role, access) => {
    const [done] = await tx.select({ status: crmTasks.status, version: crmTasks.version, seriesId: crmTasks.seriesId }).from(crmTasks)
      .where(and(eq(crmTasks.tenantId, tenantId), eq(crmTasks.id, id))).for("update");
    if (!done) throw missingTask();
    if (done.version !== version || done.status !== "done") throw stale();
    if (nextTaskId) {
      const [next] = await tx.select({ status: crmTasks.status, version: crmTasks.version, seriesId: crmTasks.seriesId, archivedAt: crmTasks.archivedAt }).from(crmTasks)
        .where(and(eq(crmTasks.tenantId, tenantId), eq(crmTasks.id, nextTaskId))).for("update");
      // Version 1 and open: nobody has touched the occurrence since the completion made it.
      if (nextTaskId === id || !next || !done.seriesId || next.seriesId !== done.seriesId || next.version !== 1 || next.status !== "open" || next.archivedAt) {
        throw new AccessError(409, message("Errors.theNextTaskHasChanged"), { reason: "next_changed" });
      }
      await applyTaskChange(tx, userId, tenantId, access, nextTaskId, 1, {}, true, undefined);
    }
    return applyTaskChange(tx, userId, tenantId, access, id, version, { status }, undefined, undefined, undefined, true);
  });
}

/**
 * Board drag and keyboard move: one request with the target column and, for a project task, the index in that column, under the task's version.
 * Moving into Done completes the task (and creates the next occurrence of a repeating one); out of Done reopens it. Done is ordered by completion,
 * so an index there is ignored, and a task without a project has no position (the all-tasks board orders by due date).
 */
export function moveTask(db: Database, userId: string, workspace: string, task: string, data: TaskMove) {
  const id = uuidInput.parse(task);
  const parsed = taskMove.safeParse(data);
  if (!parsed.success) throw invalidTask();
  const { status, index, version } = parsed.data;
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:write", async (tx, tenantId, _role, access) => {
    // The board's lock comes before any task row (lockBoards): read the project without a lock, lock it, then lock the task and check it did not move.
    const renumbers = status !== "done" && index !== undefined;
    const own = and(eq(crmTasks.tenantId, tenantId), eq(crmTasks.id, id));
    const [seen] = renumbers ? await tx.select({ projectId: crmTasks.projectId }).from(crmTasks).where(own) : [];
    if (seen?.projectId) await lockBoards(tx, seen.projectId);
    const [current] = await tx.select({ campaignId: crmTasks.campaignId, projectId: crmTasks.projectId, archivedAt: crmTasks.archivedAt, version: crmTasks.version }).from(crmTasks).where(own).for("update");
    if (!current || current.archivedAt) throw missingTask();
    await checkLiveCampaign(tx, tenantId, current.campaignId);
    if (current.version !== version || (renumbers && current.projectId !== seen?.projectId)) throw stale();
    let position: number | undefined;
    if (current.projectId && status !== "done" && index !== undefined) {
      // Renumbers the target column in one statement (only rows whose position changes).
      const column = await tx.select({ id: crmTasks.id }).from(crmTasks)
        .where(and(eq(crmTasks.tenantId, tenantId), eq(crmTasks.projectId, current.projectId), eq(crmTasks.status, status), isNull(crmTasks.archivedAt), ne(crmTasks.id, id)))
        .orderBy(asc(crmTasks.boardPosition), asc(crmTasks.createdAt), asc(crmTasks.id));
      const order = column.map((row) => row.id);
      position = Math.min(index, order.length);
      order.splice(position, 0, id);
      await tx.execute(sql`update crm_tasks t set board_position = o.position - 1 from unnest(${`{${order.join(",")}}`}::uuid[]) with ordinality as o(id, position)
        where t.tenant_id = ${tenantId}::uuid and t.id = o.id and t.id <> ${id}::uuid and t.board_position <> o.position - 1`);
    }
    return applyTaskChange(tx, userId, tenantId, access, id, version, { status }, undefined, undefined, position);
  });
}

// ---------------------------------------------------------------------------
// Reading tasks.
const taskColumns = {
  id: crmTasks.id, title: crmTasks.title, body: crmTasks.body, status: crmTasks.status, priority: crmTasks.priority, dueAt: crmTasks.dueAt,
  assigneeUserId: crmTasks.assigneeUserId, contactId: crmTasks.contactId, companyId: crmTasks.companyId, opportunityId: crmTasks.opportunityId,
  completedAt: crmTasks.completedAt, archivedAt: crmTasks.archivedAt, version: crmTasks.version, createdAt: crmTasks.createdAt, updatedAt: crmTasks.updatedAt, createdBy: crmTasks.createdBy,
  campaignId: crmTasks.campaignId, isMilestone: crmTasks.isMilestone, milestoneId: crmTasks.milestoneId, projectId: crmTasks.projectId, boardPosition: crmTasks.boardPosition, repeat: crmTasks.repeat, seriesId: crmTasks.seriesId,
};
type TaskSelect = { [K in keyof typeof taskColumns]: TaskRow[K] };
/**
 * Names for the assignee (current members only), the project and linked records, tenant-scoped, plus subtask counts. A linked person,
 * organization or deal is named only for a viewer with CRM read on that kind of record (Tasks sit under Office, so a reader may have no CRM
 * access): otherwise the id stays and the name is null, and screens show "Linked person" and so on.
 */
async function attachTaskNames(tx: Transaction, tenantId: string, rows: TaskSelect[], access: string) {
  const ids = (key: "contactId" | "companyId" | "opportunityId" | "assigneeUserId" | "projectId") => [...new Set(rows.map((row) => row[key]).filter((value): value is string => !!value))];
  const [contactIds, companyIds, dealIds, assigneeIds, projectIds, taskIds] = [ids("contactId"), ids("companyId"), ids("opportunityId"), ids("assigneeUserId"), ids("projectId"), rows.map((row) => row.id)];
  const people = contactIds.length && can(access, "contacts:read") ? await tx.select({ id: contacts.id, name: contacts.name }).from(contacts).where(and(eq(contacts.tenantId, tenantId), inArray(contacts.id, contactIds), isNull(contacts.erasedAt))) : [];
  const orgs = companyIds.length && can(access, "companies:read") ? await tx.select({ id: companies.id, name: companies.name }).from(companies).where(and(eq(companies.tenantId, tenantId), inArray(companies.id, companyIds))) : [];
  const deals = dealIds.length && can(access, "opportunities:read") ? await tx.select({ id: opportunities.id, name: opportunities.name }).from(opportunities).where(and(eq(opportunities.tenantId, tenantId), inArray(opportunities.id, dealIds))) : [];
  const assignees = assigneeIds.length ? await tx.select({ id: users.id, name: users.name, email: users.email }).from(workspaceMembers).innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.tenantId, tenantId), inArray(workspaceMembers.userId, assigneeIds))) : [];
  const projects = projectIds.length ? await tx.select({ id: taskProjects.id, name: taskProjects.name, color: taskProjects.color, archivedAt: taskProjects.archivedAt }).from(taskProjects)
    .where(and(eq(taskProjects.tenantId, tenantId), inArray(taskProjects.id, projectIds))) : [];
  const counts = taskIds.length ? await tx.select({ taskId: crmTaskSubtasks.taskId, total: count(), done: sql<number>`count(*) filter (where ${crmTaskSubtasks.done})` }).from(crmTaskSubtasks)
    .where(and(eq(crmTaskSubtasks.tenantId, tenantId), inArray(crmTaskSubtasks.taskId, taskIds))).groupBy(crmTaskSubtasks.taskId) : [];
  return rows.map((row) => {
    const assignee = assignees.find((item) => item.id === row.assigneeUserId), project = projects.find((item) => item.id === row.projectId);
    const subtasks = counts.find((item) => item.taskId === row.id);
    return {
      ...row,
      contactName: people.find((item) => item.id === row.contactId)?.name ?? null,
      companyName: orgs.find((item) => item.id === row.companyId)?.name ?? null,
      dealName: deals.find((item) => item.id === row.opportunityId)?.name ?? null,
      assigneeName: assignee ? assignee.name || assignee.email : null,
      projectName: project?.name ?? null, projectColor: project?.color ?? null, projectArchived: !!project?.archivedAt,
      subtasksTotal: Number(subtasks?.total ?? 0), subtasksDone: Number(subtasks?.done ?? 0),
    };
  });
}
export type TaskView = Awaited<ReturnType<typeof attachTaskNames>>[number];
async function loadMembers(tx: Transaction, tenantId: string) {
  const rows = await tx.select({ id: users.id, name: users.name, email: users.email }).from(workspaceMembers).innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(eq(workspaceMembers.tenantId, tenantId)).orderBy(asc(users.name), asc(users.id));
  return rows.map((row) => ({ id: row.id, name: row.name || row.email }));
}
/** Start of a day (YYYY-MM-DD) in the ministry's time zone, as an instant. */
function dayStart(day: string, timeZone: string) { return zonedToInstant(`${day}T00:00`, timeZone) ?? zonedStartOfDay(Number(day.slice(0, 4)), Number(day.slice(5, 7)), Number(day.slice(8, 10)), timeZone); }
function dayAfter(day: string) { const next = new Date(`${day}T12:00:00Z`); next.setUTCDate(next.getUTCDate() + 1); return next.toISOString().slice(0, 10); }
/** Start of today and of tomorrow in the ministry's time zone, as instants. */
function dayBounds(now: Date, timeZone: string) {
  const today = zonedDay(now, timeZone);
  return { start: dayStart(today, timeZone), end: dayStart(dayAfter(today), timeZone) };
}
const notDone = ne(crmTasks.status, "done");
/** A task of an archived project stays out of the lists, the calendar and reminders until the project is restored. */
const liveProject = sql`not exists (select 1 from campaigns pc where pc.tenant_id = ${crmTasks.tenantId} and pc.id = ${crmTasks.campaignId} and pc.archived_at is not null)`;
const prioritySort = sql`case ${crmTasks.priority} when 'high' then 3 when 'medium' then 2 when 'low' then 1 else 0 end`;
const sortColumns = { due: crmTasks.dueAt, created: crmTasks.createdAt, updated: crmTasks.updatedAt, priority: prioritySort, title: sql`lower(${crmTasks.title})` };

type Filters = Omit<TaskQuery, "status" | "sort" | "page">;
/** The shared list and board filters. "me" means the signed-in member; a project filter names a project of this ministry. */
async function taskFilters(tx: Transaction, userId: string, tenantId: string, query: Filters, members: { id: string }[], now: Date) {
  const { start, end } = dayBounds(now, await ministryTimeZone(tx, tenantId));
  const assignee = query.assignee === "me" ? userId : query.assignee;
  if (assignee !== "any" && assignee !== "none" && !members.some((member) => member.id === assignee)) throw notMember();
  if (query.project !== "all" && query.project !== "none") {
    const [project] = await tx.select({ id: taskProjects.id }).from(taskProjects).where(and(eq(taskProjects.tenantId, tenantId), eq(taskProjects.id, query.project)));
    if (!project) throw missingProject();
  }
  const pattern = likePattern(query.q);
  return [
    assignee === "any" ? undefined : assignee === "none" ? isNull(crmTasks.assigneeUserId) : eq(crmTasks.assigneeUserId, assignee),
    query.due === "overdue" ? and(notDone, lt(crmTasks.dueAt, now))
      : query.due === "today" ? and(gte(crmTasks.dueAt, start), lt(crmTasks.dueAt, end), or(eq(crmTasks.status, "done"), gte(crmTasks.dueAt, now)))
      : query.due === "by_today" ? and(lt(crmTasks.dueAt, end), or(notDone, gte(crmTasks.dueAt, start)))
      : query.due === "upcoming" ? gte(crmTasks.dueAt, end) : query.due === "none" ? isNull(crmTasks.dueAt) : undefined,
    query.related === "person" ? isNotNull(crmTasks.contactId) : query.related === "company" ? isNotNull(crmTasks.companyId) : query.related === "deal" ? isNotNull(crmTasks.opportunityId)
      : query.related === "none" ? and(isNull(crmTasks.contactId), isNull(crmTasks.companyId), isNull(crmTasks.opportunityId)) : undefined,
    query.campaign ? eq(crmTasks.campaignId, query.campaign) : undefined,
    query.project === "all" ? undefined : query.project === "none" ? isNull(crmTasks.projectId) : eq(crmTasks.projectId, query.project),
    query.q ? or(ilike(crmTasks.title, pattern), ilike(crmTasks.body, pattern)) : undefined,
  ];
}
function statusFilter(status: TaskQuery["status"]) {
  return status === "all" ? undefined : status === "open" ? notDone : eq(crmTasks.status, status === "todo" ? "open" : status);
}

/** The Tasks page: one server query with URL filters, 20 per page. */
export function listTasks(db: Database, userId: string, workspace: string, query: TaskQuery, { limit = TASK_PAGE_SIZE }: { limit?: number } = {}) {
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:read", async (tx, tenantId, _role, access) => {
    const now = new Date(), members = await loadMembers(tx, tenantId);
    const base = and(eq(crmTasks.tenantId, tenantId), isNull(crmTasks.archivedAt), liveProject);
    const where = and(base, statusFilter(query.status), ...await taskFilters(tx, userId, tenantId, query, members, now));
    const [{ total }] = await tx.select({ total: count() }).from(crmTasks).where(where);
    const [direction, key] = query.sort.startsWith("-") ? ["desc", query.sort.slice(1)] as const : ["asc", query.sort] as const;
    const rows = await tx.select(taskColumns).from(crmTasks).where(where)
      .orderBy(sql`${sortColumns[key as keyof typeof sortColumns]} ${sql.raw(direction)} nulls last`, desc(crmTasks.createdAt), asc(crmTasks.id))
      .limit(limit).offset((query.page - 1) * limit);
    const [{ any }] = await tx.select({ any: count() }).from(crmTasks).where(base);
    return { tasks: await attachTaskNames(tx, tenantId, rows, access), total, page: query.page, members, empty: any === 0, now: now.toISOString() };
  });
}

/**
 * The four counts behind the phone Tasks cards (Today, Overdue, Upcoming, Completed), over the list's assignee, link and project filters but not its
 * search, status or due choice. Each is the same predicate the list uses for that chip, so a card and the list it opens always agree.
 */
export function taskBucketCounts(db: Database, userId: string, workspace: string, query: TaskQuery) {
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:read", async (tx, tenantId) => {
    const now = new Date(), members = await loadMembers(tx, tenantId);
    const base = and(eq(crmTasks.tenantId, tenantId), isNull(crmTasks.archivedAt), liveProject);
    const buckets = { today: { status: "open", due: "today" }, overdue: { status: "open", due: "overdue" }, upcoming: { status: "open", due: "upcoming" }, done: { status: "done", due: "" } } as const;
    const counts = { today: 0, overdue: 0, upcoming: 0, done: 0 };
    for (const key of Object.keys(buckets) as (keyof typeof buckets)[]) {
      const next = { ...query, ...buckets[key], q: "", page: 1 };
      const [{ total }] = await tx.select({ total: count() }).from(crmTasks).where(and(base, statusFilter(next.status), ...await taskFilters(tx, userId, tenantId, next, members, now)));
      counts[key] = total;
    }
    return counts;
  });
}

/**
 * The board: To do, In progress and Done over the list filters. A project board orders each open column by board position; the all-tasks board
 * by due date. Open columns show up to 200 cards; Done the 50 most recently completed per page (`donePage`). `total` counts the whole column.
 */
export function getTaskBoard(db: Database, userId: string, workspace: string, query: TaskBoardQuery) {
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:read", async (tx, tenantId, _role, access) => {
    const now = new Date(), members = await loadMembers(tx, tenantId);
    const where = and(eq(crmTasks.tenantId, tenantId), isNull(crmTasks.archivedAt), liveProject, ...await taskFilters(tx, userId, tenantId, query, members, now));
    const project = query.project !== "all" && query.project !== "none";
    const columns = [];
    for (const status of boardColumns) {
      const inColumn = and(where, eq(crmTasks.status, status));
      const [{ total }] = await tx.select({ total: count() }).from(crmTasks).where(inColumn);
      const order = status === "done" ? [sql`${crmTasks.completedAt} desc nulls last`, desc(crmTasks.id)]
        : project ? [asc(crmTasks.boardPosition), asc(crmTasks.createdAt), asc(crmTasks.id)] : [sql`${crmTasks.dueAt} asc nulls last`, desc(crmTasks.createdAt), asc(crmTasks.id)];
      const rows = await tx.select(taskColumns).from(crmTasks).where(inColumn).orderBy(...order)
        .limit(status === "done" ? BOARD_DONE_PAGE : BOARD_COLUMN_LIMIT).offset(status === "done" ? (query.donePage - 1) * BOARD_DONE_PAGE : 0);
      columns.push({ status, tasks: await attachTaskNames(tx, tenantId, rows, access), total });
    }
    return { columns, members, now: now.toISOString() };
  });
}

/**
 * Due tasks for a calendar range (Office Calendar and project calendar): not archived, due in [from, to] (days in the task time zone).
 * `mine` = assigned to me (T1b adds roles and watching). Title, status, due, project colour and priority only: no notes and no CRM labels.
 */
export function listTaskCalendar(db: Database, userId: string, workspace: string, query: TaskCalendarQuery) {
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:read", async (tx, tenantId) => {
    const timeZone = await ministryTimeZone(tx, tenantId), start = dayStart(query.from, timeZone), end = dayStart(dayAfter(query.to), timeZone);
    if (!start || !end) throw new AccessError(400, message("Errors.checkTheCalendarRange"));
    if (query.project !== "all" && query.project !== "none") {
      const [project] = await tx.select({ id: taskProjects.id }).from(taskProjects).where(and(eq(taskProjects.tenantId, tenantId), eq(taskProjects.id, query.project)));
      if (!project) throw missingProject();
    }
    const rows = await tx.select({ id: crmTasks.id, title: crmTasks.title, status: crmTasks.status, dueAt: crmTasks.dueAt, priority: crmTasks.priority, repeat: crmTasks.repeat,
      campaignId: crmTasks.campaignId, isMilestone: crmTasks.isMilestone, projectId: crmTasks.projectId, projectColor: taskProjects.color })
      .from(crmTasks).leftJoin(taskProjects, and(eq(taskProjects.tenantId, crmTasks.tenantId), eq(taskProjects.id, crmTasks.projectId)))
      .where(and(eq(crmTasks.tenantId, tenantId), isNull(crmTasks.archivedAt), liveProject, gte(crmTasks.dueAt, start), lt(crmTasks.dueAt, end),
        query.scope === "mine" ? eq(crmTasks.assigneeUserId, userId) : undefined,
        query.campaign ? eq(crmTasks.campaignId, query.campaign) : undefined,
        query.project === "all" ? undefined : query.project === "none" ? isNull(crmTasks.projectId) : eq(crmTasks.projectId, query.project)))
      .orderBy(asc(crmTasks.dueAt), asc(crmTasks.id)).limit(CALENDAR_LIMIT + 1);
    return { tasks: rows.slice(0, CALENDAR_LIMIT), truncated: rows.length > CALENDAR_LIMIT };
  });
}

/** One task with its subtasks (in order) and names. */
export function getTask(db: Database, userId: string, workspace: string, task: string) {
  const id = uuidInput.parse(task);
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:read", async (tx, tenantId, _role, access) => {
    const [row] = await tx.select(taskColumns).from(crmTasks).where(and(eq(crmTasks.tenantId, tenantId), eq(crmTasks.id, id)));
    if (!row) throw missingTask();
    const subtasks = await tx.select({ id: crmTaskSubtasks.id, title: crmTaskSubtasks.title, done: crmTaskSubtasks.done, doneAt: crmTaskSubtasks.doneAt, position: crmTaskSubtasks.position })
      .from(crmTaskSubtasks).where(and(eq(crmTaskSubtasks.tenantId, tenantId), eq(crmTaskSubtasks.taskId, id))).orderBy(asc(crmTaskSubtasks.position), asc(crmTaskSubtasks.id));
    return { ...(await attachTaskNames(tx, tenantId, [row], access))[0], subtasks };
  });
}

/** Tasks linked to a person, company or deal: not done first (by due date), then recently done. */
export function listRelatedTasks(db: Database, userId: string, workspace: string, type: "person" | "company" | "deal", record: string) {
  const id = uuidInput.parse(record);
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:read", async (tx, tenantId, _role, access) => {
    const column = type === "person" ? crmTasks.contactId : type === "company" ? crmTasks.companyId : crmTasks.opportunityId;
    const rows = await tx.select(taskColumns).from(crmTasks).where(and(eq(crmTasks.tenantId, tenantId), eq(column, id), isNull(crmTasks.archivedAt)))
      .orderBy(sql`case when ${crmTasks.status} <> 'done' then 0 else 1 end`, sql`${crmTasks.dueAt} asc nulls last`, desc(crmTasks.completedAt), desc(crmTasks.createdAt))
      .limit(RELATED_TASKS_LIMIT);
    return { tasks: await attachTaskNames(tx, tenantId, rows, access), members: await loadMembers(tx, tenantId), now: new Date().toISOString() };
  });
}

// ---------------------------------------------------------------------------
// Notes.
export function createNote(db: Database, userId: string, workspace: string, data: NoteInput, key?: unknown) {
  const parsed = noteInput.safeParse(data);
  if (!parsed.success) throw new AccessError(400, message("Errors.checkTheNote"));
  const input = parsed.data;
  return withTenant(db, userId, uuidInput.parse(workspace), "notes:write", (tx, tenantId) => once(tx, { tenantId, userId, kind: "crm.note", key, input }, async () => {
    const relations = { contactId: input.target === "person" ? input.targetId : null, companyId: input.target === "company" ? input.targetId : null, opportunityId: input.target === "deal" ? input.targetId : null };
    await readTaskRelations(tx, tenantId, relations);
    const [note] = await tx.insert(crmNotes).values({ tenantId, body: input.body, ...relations, createdBy: userId }).returning().catch(guarded);
    await audit(tx, tenantId, userId, "note.create", note.id, relationMetadata(relations));
    await emitCrmEvent(tx, tenantId, "crm.note.created", `crm:note:${note.id}:created`, notePayload(note, userId));
    return { id: note.id, version: note.version };
  }));
}
type NoteRow = typeof crmNotes.$inferSelect;
/** Note bodies never leave the database in events: length only. */
function notePayload(note: NoteRow, actorId: string) {
  return { noteId: note.id, tenantId: note.tenantId, actorId, version: note.version, contactId: note.contactId, companyId: note.companyId, opportunityId: note.opportunityId,
    archived: !!note.archivedAt, body: { redacted: true as const, length: note.body.length } };
}
/** Authors edit or archive their own notes; owners and admins can moderate any note. */
export function updateNote(db: Database, userId: string, workspace: string, note: string, data: NotePatch) {
  const id = uuidInput.parse(note);
  const parsed = notePatch.safeParse(data);
  if (!parsed.success) throw new AccessError(400, message("Errors.checkTheNote"));
  const { version, archived, body } = parsed.data;
  return withTenant(db, userId, uuidInput.parse(workspace), "notes:write", async (tx, tenantId, role) => {
    const [current] = await tx.select().from(crmNotes).where(and(eq(crmNotes.tenantId, tenantId), eq(crmNotes.id, id))).for("update");
    if (!current) throw missingNote();
    if (current.createdBy !== userId && role !== "owner" && role !== "admin") throw new AccessError(403, message("Errors.onlyTheAuthorCanChangeThisNote"));
    if (current.version !== version) throw stale();
    if (current.opportunityId) {
      const [deal] = await tx.select({ archivedAt: opportunities.archivedAt }).from(opportunities).where(and(eq(opportunities.tenantId, tenantId), eq(opportunities.id, current.opportunityId))).for("share");
      if (deal?.archivedAt) throw archivedDeal();
    }
    const edited = body !== undefined && body !== current.body;
    const archive = archived === undefined ? null : archived && !current.archivedAt ? "archive" : !archived && current.archivedAt ? "restore" : null;
    if (!edited && !archive) return { id, version: current.version };
    const [row] = await tx.update(crmNotes).set({
      ...(edited ? { body, editedAt: new Date() } : {}), ...(archive ? { archivedAt: archive === "archive" ? new Date() : null } : {}),
      updatedAt: new Date(), version: sql`${crmNotes.version} + 1`,
    }).where(and(eq(crmNotes.tenantId, tenantId), eq(crmNotes.id, id), eq(crmNotes.version, version))).returning();
    if (!row) throw stale();
    const relations = relationMetadata({ contactId: row.contactId, companyId: row.companyId, opportunityId: row.opportunityId });
    await audit(tx, tenantId, userId, archive === "archive" ? "note.archive" : archive === "restore" ? "note.restore" : "note.update", id, relations);
    await emitCrmEvent(tx, tenantId, archive === "archive" ? "crm.note.archived" : "crm.note.updated", `crm:note:${id}:v${row.version}:${archive === "archive" ? "archived" : "updated"}`, notePayload(row, userId));
    return { id, version: row.version };
  });
}

// ---------------------------------------------------------------------------
// Notifications. In-app only (email and push are hard-off). Due and overdue notices are
// generated lazily, once per task, kind and due time, when the recipient loads the badge or list; no
// job runs (real-time delivery needs the later job slice).
/** An open task becomes "overdue" this long after its due time; before that it is "due". */
export const OVERDUE_GRACE_MS = 3_600_000;
export type NotificationPreferences = { due: boolean; overdue: boolean };
async function loadPreferences(tx: Transaction, tenantId: string, userId: string): Promise<NotificationPreferences> {
  const [row] = await tx.select({ due: crmNotificationPreferences.due, overdue: crmNotificationPreferences.overdue }).from(crmNotificationPreferences)
    .where(and(eq(crmNotificationPreferences.tenantId, tenantId), eq(crmNotificationPreferences.userId, userId)));
  return row ?? { due: true, overdue: true };
}
/** Inserts the missing due/overdue rows for my open tasks; the unique key makes concurrent loads safe. */
async function generateDueNotifications(tx: Transaction, tenantId: string, userId: string, preferences: NotificationPreferences, now: Date) {
  const grace = new Date(now.getTime() - OVERDUE_GRACE_MS);
  for (const [kind, enabled, window] of [
    ["task_due", preferences.due, and(lte(crmTasks.dueAt, now), gt(crmTasks.dueAt, grace))],
    ["task_overdue", preferences.overdue, lte(crmTasks.dueAt, grace)],
  ] as const) {
    if (!enabled) continue;
    const candidates = tx.select({ tenantId: crmTasks.tenantId, recipientUserId: crmTasks.assigneeUserId, taskId: crmTasks.id, dueAt: crmTasks.dueAt, kind: sql<string>`${kind}` })
      .from(crmTasks).where(and(eq(crmTasks.tenantId, tenantId), eq(crmTasks.assigneeUserId, userId), sql`${crmTasks.status} <> 'done'`, isNull(crmTasks.archivedAt), liveProject, window,
        // Skip tasks that already have this notice, so a backlog larger than the cap drains over repeated loads.
        sql`not exists (select 1 from crm_notifications n where n.tenant_id = ${crmTasks.tenantId} and n.task_id = ${crmTasks.id} and n.recipient_user_id = ${userId} and n.kind = ${kind} and n.due_at = ${crmTasks.dueAt})`))
      .orderBy(asc(crmTasks.dueAt), asc(crmTasks.id)).limit(200);
    await tx.execute(sql`insert into crm_notifications (tenant_id, recipient_user_id, actor_user_id, task_id, due_at, kind) select c."tenant_id", c."recipient_user_id", c."recipient_user_id", c."task_id", c."due_at", c."kind" from (${candidates}) as c(tenant_id, recipient_user_id, task_id, due_at, kind) on conflict do nothing`);
  }
}
/** Due/overdue notices follow the task: completing, archiving, rescheduling or reassigning it hides them. */
function visibleNotice(userId: string, preferences: NotificationPreferences) {
  const kinds = (["due", "overdue"] as const).filter((key) => preferences[key]).map((key) => `task_${key}` as const);
  return and(liveProject, or(eq(crmNotifications.kind, "task_assigned"), kinds.length ? and(inArray(crmNotifications.kind, kinds), notDone, isNull(crmTasks.archivedAt), eq(crmTasks.assigneeUserId, userId), eq(crmTasks.dueAt, crmNotifications.dueAt)) : undefined));
}
const notificationTaskJoin = and(eq(crmTasks.tenantId, crmNotifications.tenantId), eq(crmTasks.id, crmNotifications.taskId));
function ownVisibleNotifications(tenantId: string, userId: string, preferences: NotificationPreferences) {
  return and(eq(crmNotifications.tenantId, tenantId), eq(crmNotifications.recipientUserId, userId), visibleNotice(userId, preferences));
}

/** 0335: the gift reminder is worked out on the read, so its switch is read here. */
async function toldGivingReminders(tx: Transaction, tenantId: string, userId: string, now: Date) {
  const [quiet] = await tx.select({ id: notificationMutes.id }).from(notificationMutes).where(and(eq(notificationMutes.userId, userId), eq(notificationMutes.tenantId, tenantId), eq(notificationMutes.kind, "giving_reminder")));
  return quiet ? [] : visibleGivingReminders(tx, tenantId, userId, now);
}

/** Generate due reminders and count unread task notices without loading list rows. */
export function unreadNotificationCount(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:read", async (tx, tenantId, _role, access) => {
    const preferences = await loadPreferences(tx, tenantId, userId);
    const now = new Date();
    await generateDueNotifications(tx, tenantId, userId, preferences, now);
    const giving = fundraisingEnabled() && can(access, "giving:read_donors") ? await toldGivingReminders(tx, tenantId, userId, now) : [];
    const givingUnread = giving.filter((row) => row.readAt === null).length;
    const mine = ownVisibleNotifications(tenantId, userId, preferences);
    const [{ unread }] = await tx.select({ unread: count() }).from(crmNotifications)
      .innerJoin(crmTasks, notificationTaskJoin).where(and(mine, isNull(crmNotifications.readAt)));
    return { unread: unread + givingUnread };
  });
}

export function listNotifications(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:read", async (tx, tenantId, _role, access) => {
    const preferences = await loadPreferences(tx, tenantId, userId);
    const now = new Date();
    await generateDueNotifications(tx, tenantId, userId, preferences, now);
    const giving = fundraisingEnabled() && can(access, "giving:read_donors") ? await toldGivingReminders(tx, tenantId, userId, now) : [];
    const givingUnread = giving.filter((row) => row.readAt === null).length;
    // RLS limits these rows to the caller; the explicit filter keeps the intent obvious.
    const mine = ownVisibleNotifications(tenantId, userId, preferences);
    const rows = await tx.select({ id: crmNotifications.id, kind: crmNotifications.kind, taskId: crmNotifications.taskId, readAt: crmNotifications.readAt, createdAt: crmNotifications.createdAt, dueAt: crmNotifications.dueAt,
      actorUserId: crmNotifications.actorUserId, taskTitle: crmTasks.title, taskStatus: crmTasks.status, taskArchived: crmTasks.archivedAt })
      .from(crmNotifications).innerJoin(crmTasks, notificationTaskJoin).where(mine)
      .orderBy(desc(crmNotifications.createdAt), desc(crmNotifications.id)).limit(20);
    const actorIds = [...new Set(rows.map((row) => row.actorUserId).filter((value): value is string => !!value))];
    const actors = actorIds.length ? await tx.select({ id: users.id, name: users.name, email: users.email }).from(workspaceMembers).innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(and(eq(workspaceMembers.tenantId, tenantId), inArray(workspaceMembers.userId, actorIds))) : [];
    const [{ unread }] = await tx.select({ unread: count() }).from(crmNotifications).innerJoin(crmTasks, notificationTaskJoin).where(and(mine, isNull(crmNotifications.readAt)));
    const [{ overdue }] = await tx.select({ overdue: count() }).from(crmTasks).where(and(eq(crmTasks.tenantId, tenantId), eq(crmTasks.assigneeUserId, userId), notDone, isNull(crmTasks.archivedAt), liveProject, lt(crmTasks.dueAt, new Date())));
    const taskItems = rows.map((row) => {
      const actor = actors.find((item) => item.id === row.actorUserId);
      return { ...row, actorName: actor ? actor.name || actor.email : null };
    });
    // The existing bell can render a due notice with a title. The giving payload identifies the schedule for API consumers.
    const givingItems = giving.map((row) => ({
      id: row.id, kind: "task_due" as const, readAt: row.readAt, createdAt: row.createdAt, actorName: null,
      dueAt: new Date(row.dueOn), taskId: null, taskTitle: `Recurring gift expected (${row.dueOn})`,
      taskStatus: "open", taskArchived: null, actorUserId: null,
      givingReminder: { recurrenceId: row.recurrenceId, dueOn: row.dueOn },
    }));
    const items = [...taskItems, ...givingItems].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id)).slice(0, 20);
    return { items, unread: unread + givingUnread, overdue, preferences };
  });
}
/** Turn due or overdue notices on or off for the caller in this ministry (default on). */
export function setNotificationPreferences(db: Database, userId: string, workspace: string, patch: Partial<NotificationPreferences>) {
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:read", async (tx, tenantId) => {
    const next = { ...(await loadPreferences(tx, tenantId, userId)), ...patch };
    await tx.insert(crmNotificationPreferences).values({ tenantId, userId, ...next })
      .onConflictDoUpdate({ target: [crmNotificationPreferences.tenantId, crmNotificationPreferences.userId], set: { ...next, updatedAt: new Date() } });
    return next;
  });
}
export function markNotificationsRead(db: Database, userId: string, workspace: string, ids: string[] | "all") {
  const list = ids === "all" ? "all" : ids.map((id) => uuidInput.parse(id));
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:read", async (tx, tenantId, _role, access) => {
    const updated = await tx.update(crmNotifications).set({ readAt: new Date() })
      .where(and(eq(crmNotifications.tenantId, tenantId), eq(crmNotifications.recipientUserId, userId), isNull(crmNotifications.readAt), isNull(crmNotifications.ownershipOfferId), isNull(crmNotifications.volunteerSlotId), isNull(crmNotifications.volunteerRoleId), list === "all" ? undefined : inArray(crmNotifications.id, list.length ? list : ["00000000-0000-4000-8000-000000000000"])))
      .returning({ id: crmNotifications.id });
    const givingMarked = fundraisingEnabled() && can(access, "giving:read_donors")
      ? await markGivingRemindersRead(tx, tenantId, userId, list) : 0;
    return { marked: updated.length + givingMarked };
  });
}
/** Whether a role may write tasks or notes (for hiding controls). */
export const taskAbilities = (role: string) => ({ tasks: can(role, "tasks:write"), notes: can(role, "notes:write"), moderate: role === "owner" || role === "admin" });
