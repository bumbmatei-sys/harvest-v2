import { and, asc, count, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, crmTasks, taskProjects } from "../db/schema";
import { message } from "../i18n/messages";
import { uuidInput } from "../lib/contact-input";
import { TASK_PROJECT_MAX, taskProjectInput, taskProjectPatch, type TaskProjectInput, type TaskProjectPatch } from "../lib/crm-tasks";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

// Tasks T1a: projects group Office tasks. Every member who can read tasks sees every project (no project members); writers create, rename,
// recolour, reorder, archive and restore under the project's version. Projects are archived, never deleted. Audit rows carry ids and field names only.
const missing = () => new AccessError(404, message("Errors.thisProjectIsNotAvailable"));
const invalid = () => new AccessError(400, message("Errors.checkTheProjectDetails"));
const stale = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { reason: "stale" });
const duplicate = () => new AccessError(409, message("Errors.aProjectWithThisNameExists"), { reason: "duplicate_name" });
const limit = () => new AccessError(409, message("Errors.projectLimitReached"), { reason: "project_limit" });
function guarded(error: unknown): never {
  const own = error as { constraint?: string; cause?: { constraint?: string } } | null;
  if ((own?.cause?.constraint ?? own?.constraint) === "task_projects_active_name_idx") throw duplicate();
  throw error;
}
/** One writer at a time per ministry for the count and order of active projects. */
const lockProjects = (tx: Transaction, tenantId: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${JSON.stringify(["task-projects", tenantId])}, 0))`);
const active = (tenantId: string) => and(eq(taskProjects.tenantId, tenantId), isNull(taskProjects.archivedAt));
async function activeCount(tx: Transaction, tenantId: string, except?: string) {
  const [{ n }] = await tx.select({ n: count() }).from(taskProjects).where(and(active(tenantId), except ? ne(taskProjects.id, except) : undefined));
  return n;
}
/** Puts an active project at `index` (the end when omitted) and renumbers the active list in one statement. */
async function place(tx: Transaction, tenantId: string, projectId: string, index?: number) {
  const rows = await tx.select({ id: taskProjects.id }).from(taskProjects).where(and(active(tenantId), ne(taskProjects.id, projectId)))
    .orderBy(asc(taskProjects.position), asc(taskProjects.createdAt), asc(taskProjects.id));
  const order = rows.map((row) => row.id);
  const at = Math.min(index ?? order.length, order.length);
  order.splice(at, 0, projectId);
  await tx.execute(sql`update task_projects p set position = o.position - 1 from unnest(${`{${order.join(",")}}`}::uuid[]) with ordinality as o(id, position)
    where p.tenant_id = ${tenantId}::uuid and p.id = o.id and p.id <> ${projectId}::uuid and p.position <> o.position - 1`);
  return at;
}
async function audit(tx: Transaction, tenantId: string, actorId: string, action: string, targetId: string, metadata: Record<string, string> = {}) {
  await tx.insert(auditLogs).values({ tenantId, actorId, action, targetId, metadata });
}

const listQuery = z.object({ campaign: z.uuid().optional(), archived: z.enum(["0", "1"]).default("0") }).strict();
/** Active projects in order (or archived ones with `archived=1`), each with its open (not done) and done task counts. */
export function listTaskProjects(db: Database, userId: string, workspace: string, raw: Record<string, unknown> = {}) {
  const query = listQuery.safeParse(raw);
  if (!query.success) throw invalid();
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:read", async (tx, tenantId) => {
    const projects = await tx.select({ id: taskProjects.id, campaignId: taskProjects.campaignId, department: taskProjects.department, name: taskProjects.name, color: taskProjects.color, position: taskProjects.position,
      archivedAt: taskProjects.archivedAt, version: taskProjects.version, createdAt: taskProjects.createdAt }).from(taskProjects)
      .where(and(eq(taskProjects.tenantId, tenantId), query.data.campaign ? eq(taskProjects.campaignId, query.data.campaign) : undefined, query.data.archived === "1" ? isNotNull(taskProjects.archivedAt) : isNull(taskProjects.archivedAt),
        // The departments of an archived project are not offered until it is restored.
        sql`not exists (select 1 from campaigns pc where pc.tenant_id = ${taskProjects.tenantId} and pc.id = ${taskProjects.campaignId} and pc.archived_at is not null)`))
      .orderBy(asc(taskProjects.position), asc(taskProjects.createdAt), asc(taskProjects.id));
    const counts = projects.length ? await tx.select({ projectId: crmTasks.projectId, open: sql<number>`count(*) filter (where ${crmTasks.status} <> 'done')`,
      done: sql<number>`count(*) filter (where ${crmTasks.status} = 'done')` }).from(crmTasks)
      .where(and(eq(crmTasks.tenantId, tenantId), isNull(crmTasks.archivedAt), isNotNull(crmTasks.projectId))).groupBy(crmTasks.projectId) : [];
    return { projects: projects.map((project) => {
      const row = counts.find((item) => item.projectId === project.id);
      return { ...project, open: Number(row?.open ?? 0), done: Number(row?.done ?? 0) };
    }), limit: TASK_PROJECT_MAX };
  });
}

export function createTaskProject(db: Database, userId: string, workspace: string, data: TaskProjectInput) {
  const parsed = taskProjectInput.safeParse(data);
  if (!parsed.success) throw invalid();
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:write", async (tx, tenantId) => {
    await lockProjects(tx, tenantId);
    if (await activeCount(tx, tenantId) >= TASK_PROJECT_MAX) throw limit();
    const [{ last }] = await tx.select({ last: sql<number | null>`max(${taskProjects.position})` }).from(taskProjects).where(active(tenantId));
    const [row] = await tx.insert(taskProjects).values({ tenantId, name: parsed.data.name, color: parsed.data.color, position: last === null ? 0 : Number(last) + 1, createdBy: userId })
      .returning().catch(guarded);
    await audit(tx, tenantId, userId, "task_project.create", row.id, { color: row.color });
    return { id: row.id, version: row.version, position: row.position };
  });
}

/** Rename, recolour, move (`position` = index among active projects), archive or restore, under the project's version. */
export function updateTaskProject(db: Database, userId: string, workspace: string, project: string, data: TaskProjectPatch) {
  const id = uuidInput.parse(project);
  const parsed = taskProjectPatch.safeParse(data);
  if (!parsed.success) throw invalid();
  const { version, archived, position, ...input } = parsed.data;
  return withTenant(db, userId, uuidInput.parse(workspace), "tasks:write", async (tx, tenantId) => {
    await lockProjects(tx, tenantId);
    const [current] = await tx.select().from(taskProjects).where(and(eq(taskProjects.tenantId, tenantId), eq(taskProjects.id, id))).for("update");
    if (!current) throw missing();
    if (current.campaignId && archived) throw invalid();
    if (current.version !== version) throw stale();
    const fields = (["name", "color"] as const).filter((key) => input[key] !== undefined && input[key] !== current[key]);
    const archive = archived === undefined ? null : archived && !current.archivedAt ? "archive" : !archived && current.archivedAt ? "restore" : null;
    if (archive === "restore" && await activeCount(tx, tenantId, id) >= TASK_PROJECT_MAX) throw limit();
    const willBeActive = archive === "restore" || (!current.archivedAt && archive !== "archive");
    const moving = willBeActive && (position !== undefined || archive === "restore");
    if (!fields.length && !archive && !moving) return { id, version: current.version };
    const [row] = await tx.update(taskProjects).set({
      ...Object.fromEntries(fields.map((key) => [key, input[key]])),
      ...(archive ? { archivedAt: archive === "archive" ? new Date() : null } : {}),
      updatedAt: new Date(), version: sql`${taskProjects.version} + 1`,
    }).where(and(eq(taskProjects.tenantId, tenantId), eq(taskProjects.id, id), eq(taskProjects.version, version))).returning().catch(guarded);
    if (!row) throw stale();
    let placed = row.position;
    if (moving) {
      placed = await place(tx, tenantId, id, position);
      if (placed !== row.position) await tx.update(taskProjects).set({ position: placed }).where(and(eq(taskProjects.tenantId, tenantId), eq(taskProjects.id, id)));
    }
    const changed = [...fields, ...(moving && placed !== current.position ? ["position"] : [])];
    if (archive) await audit(tx, tenantId, userId, archive === "archive" ? "task_project.archive" : "task_project.restore", id);
    if (changed.length) await audit(tx, tenantId, userId, "task_project.update", id, { fields: changed.join(",") });
    return { id, version: row.version, position: placed };
  });
}
