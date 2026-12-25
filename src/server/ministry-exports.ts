import "server-only";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { auditLogs, campaigns, crmTasks, taskProjects, users, workspaceMembers } from "../db/schema";
import { message } from "../i18n/messages";
import { uuidInput } from "../lib/contact-input";
import { CSV_BOM, csvLine } from "../lib/csv";
import { listCommunities, listCommunityMembers } from "./communities";
import { EXPORT_MAX_ROWS } from "./crm-export";
import { exportCrmFormAnswerRows } from "./crm-form-publication";
import { listCrmForms } from "./crm-forms";
import { eventRoster, listEventsBetween } from "./events";
import { eventsEnabled } from "./events-mode";
import { AccessError, requirePermission } from "./permissions";
import { withTenant } from "./tenancy";

/**
 * The CSV files of Settings > Data and security beside People and Organizations (ADR 0012): the same formula protection, row limit and audit
 * row. Each reads through its screen's own permission and row security, so a file never holds more than its reader may open there.
 */
export type MinistryExport = { fileName: string; rows: number; body: string };

const day = () => new Date().toISOString().slice(0, 10);
const moment = (value: Date | string | null) => value ? new Date(value).toISOString() : "";
type Line = Parameters<typeof csvLine>[0];
function file(name: string, header: string[], lines: Line[]): MinistryExport {
  if (lines.length > EXPORT_MAX_ROWS) throw new AccessError(400, message("Errors.thisExportIsTooLarge"));
  return { fileName: `${name}-${day()}.csv`, rows: lines.length, body: CSV_BOM + [header, ...lines].map((line) => csvLine(line)).join("") };
}

/** Every project with its tasks, one row per task; a project without tasks has one row with the task columns empty. Task details and comments stay out. */
export function exportProjects(db: Database, userId: string, workspace: string): Promise<MinistryExport> {
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", async (tx, tenantId, _role, role) => {
    requirePermission(role, "tasks:read");
    const rows = await tx.select({ project: campaigns.name, status: campaigns.status, archivedAt: campaigns.archivedAt, start: campaigns.startDate, end: campaigns.endDate,
      task: crmTasks.title, taskStatus: crmTasks.status, priority: crmTasks.priority, due: crmTasks.dueAt, list: taskProjects.name,
      // Named only while they are a member here, as the task list does.
      assignee: sql<string | null>`case when ${workspaceMembers.userId} is not null then coalesce(nullif(${users.name}, ''), ${users.email}) end` })
      .from(campaigns)
      .leftJoin(crmTasks, and(eq(crmTasks.tenantId, campaigns.tenantId), eq(crmTasks.campaignId, campaigns.id), eq(crmTasks.isMilestone, false), isNull(crmTasks.archivedAt)))
      .leftJoin(taskProjects, and(eq(taskProjects.tenantId, crmTasks.tenantId), eq(taskProjects.id, crmTasks.projectId)))
      .leftJoin(workspaceMembers, and(eq(workspaceMembers.tenantId, crmTasks.tenantId), eq(workspaceMembers.userId, crmTasks.assigneeUserId)))
      .leftJoin(users, eq(users.id, workspaceMembers.userId))
      .where(eq(campaigns.tenantId, tenantId))
      .orderBy(asc(campaigns.name), asc(campaigns.id), asc(crmTasks.createdAt), asc(crmTasks.id))
      .limit(EXPORT_MAX_ROWS + 1);
    const result = file("projects", (["project", "projectStatus", "startDate", "endDate", "task", "taskStatus", "priority", "due", "assignee", "list"] as const).map((key) => message(`Exports.columns.${key}`)),
      rows.map((row) => [row.project, message(`Exports.values.project.${row.archivedAt ? "archived" : row.status}`), row.start, row.end, row.task,
        row.taskStatus ? message(`Exports.values.task.${row.taskStatus}`) : "", row.priority ? message(`Tasks.priorities.${row.priority}`) : "", moment(row.due), row.assignee, row.list]));
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "projects.export.created", targetId: null, metadata: { rows: String(result.rows) } });
    return result;
  });
}

/** Every event with who answered it, one row per response; owners and admins, as the guests screen. */
export async function exportEvents(db: Database, userId: string, workspace: string): Promise<MinistryExport> {
  const tenant = uuidInput.parse(workspace);
  if (!eventsEnabled()) throw new AccessError(404, message("Errors.communityNotFound"));
  await withTenant(db, userId, tenant, "communities:manage", async () => undefined);
  const events = await listEventsBetween(db, userId, tenant, new Date(Date.now() - 10 * 365 * 86_400_000), 15 * 365);
  const names = new Map<string, string>();
  for (const community of await listCommunities(db, userId, tenant)) for (const member of await listCommunityMembers(db, userId, tenant, community.id)) if (member.name.trim()) names.set(member.userId, member.name);
  const lines: Line[] = [];
  for (const event of events) {
    const row = [event.title, moment(event.startsAt), moment(event.endsAt), message(`Exports.values.event.${event.status}`)];
    let after: string | null = null, any = false;
    for (;;) {
      const entries = await eventRoster(db, userId, tenant, event.id, after);
      for (const entry of entries) lines.push([...row, names.get(entry.userId) ?? message("Events.unnamed"), message(`Events.rsvp.${entry.state}`), message(entry.eligible ? "Events.seatActive" : "Events.seatLapsed")]);
      any ||= entries.length > 0;
      if (entries.length < 100 || lines.length > EXPORT_MAX_ROWS) break;
      after = entries[entries.length - 1].userId;
    }
    if (!any) lines.push([...row, "", "", ""]);
    if (lines.length > EXPORT_MAX_ROWS) break;
  }
  const result = file("events", (["event", "starts", "ends", "eventStatus", "person", "response", "seat"] as const).map((key) => message(`Exports.columns.${key}`)), lines);
  await withTenant(db, userId, tenant, "communities:manage", (tx, tenantId) => tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "events.export.created", targetId: null, metadata: { rows: String(result.rows) } }));
  return result;
}

/** Every kept answer of every form, one row per question answered; those who manage forms, as the answers screen. Each form's read is logged there. */
export async function exportFormAnswers(db: Database, userId: string, workspace: string): Promise<MinistryExport> {
  const tenant = uuidInput.parse(workspace), lines: Line[] = [];
  for (const form of await listCrmForms(db, userId, tenant)) {
    lines.push(...(await exportCrmFormAnswerRows(db, userId, tenant, form.id)).map((row) => [form.title, ...row]));
    if (lines.length > EXPORT_MAX_ROWS) break;
  }
  const result = file("form-answers", (["form", "submitted", "person", "question", "answer"] as const).map((key) => message(`Exports.columns.${key}`)), lines);
  await withTenant(db, userId, tenant, "crm:forms_manage", (tx, tenantId) => tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "forms.export.created", targetId: null, metadata: { rows: String(result.rows) } }));
  return result;
}
