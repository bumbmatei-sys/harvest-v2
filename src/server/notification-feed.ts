import "server-only";
import { and, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { crmNotifications, users, volunteerRoles, volunteerSlots, volunteerRequests, volunteers, workspaceMembers } from "../db/schema";
import { feedReadInput, newestFirst, type FeedItem } from "../lib/notification-feed";
import { automaticStepNotices, readAutomaticStepNotices } from "./automatic-steps";
import { eventFeed, readEventNotices } from "./event-notices";
import { listNotifications as listTaskNotices, markNotificationsRead as markTaskNotices } from "./crm-tasks";
import { bookingNotices, readBookingNotices } from "./booking/notices";
import { intakeNotices, readIntakeNotices } from "./plan-intake-notices";
import { referralNotices } from "./church-referrals";
import { listNotifications as listDocNotices, markNotificationsRead as markDocNotices } from "./docs-notify";
import { listOwnershipNotifications, markOwnershipNotifications } from "./ownership-transfer";
import { AccessError } from "./permissions";
import { socialRouteDeps } from "./social-publish-gate";
import { listApprovalNotices, markApprovalNoticeRead } from "./social/approvals";
import { withTenant } from "./tenancy";

/**
 * The ministry's notifications in one list. Each source keeps its own permission check: a source the person may not read (or whose module is off)
 * adds nothing, and a roster notice shows only while its shift or team is visible to them. Nothing here writes a notice.
 */
const orNone = async <T,>(run: () => Promise<T[]>): Promise<T[]> => {
  try { return await run(); } catch (error) { if (error instanceof AccessError || (error as { status?: number })?.status) return []; throw error; }
};
/** The roster's kinds, shift rows and team rows (0321). */
export const rosterNoticeKinds = ["volunteer_assigned", "volunteer_changed", "volunteer_reminder", "volunteer_cancelled", "volunteer_swap_requested", "serving_accepted", "serving_declined", "serving_unavailable"] as const;

function rosterNotices(db: Database, user: string, workspace: string) {
  return withTenant(db, user, workspace, "workspace:read", async (tx, tenantId) => {
    // Row security decides which shifts and teams this person may see; a notice about one they may not is left out by the join.
    const rows = await tx.select({ id: crmNotifications.id, kind: crmNotifications.kind, readAt: crmNotifications.readAt, createdAt: crmNotifications.createdAt,
      shift: volunteerSlots.title, team: volunteerRoles.name,
      // Named only while they are a member here, as the task list does: a deleted account is never shown by its placeholder address.
      // Someone who serves without being a member is named through their volunteer record, as the roster does (name only, never the address).
      actor: sql<string | null>`coalesce(case when ${workspaceMembers.userId} is not null then coalesce(nullif(${users.name}, ''), ${users.email}) end,
        (select nullif(u.name, '') from ${volunteers} join ${users} u on u.id = ${volunteers.accountId}
          where ${volunteers.tenantId} = ${crmNotifications.tenantId} and ${volunteers.roleId} = ${crmNotifications.volunteerRoleId}
            and ${volunteers.accountId} = ${crmNotifications.actorUserId} limit 1))` })
      .from(crmNotifications)
      .leftJoin(volunteerSlots, and(eq(volunteerSlots.tenantId, crmNotifications.tenantId), eq(volunteerSlots.id, crmNotifications.volunteerSlotId)))
      .leftJoin(volunteerRoles, and(eq(volunteerRoles.tenantId, crmNotifications.tenantId), eq(volunteerRoles.id, crmNotifications.volunteerRoleId)))
      .leftJoin(workspaceMembers, and(eq(workspaceMembers.tenantId, crmNotifications.tenantId), eq(workspaceMembers.userId, crmNotifications.actorUserId)))
      .leftJoin(users, eq(users.id, workspaceMembers.userId))
      .where(and(eq(crmNotifications.tenantId, tenantId), eq(crmNotifications.recipientUserId, user), inArray(crmNotifications.kind, [...rosterNoticeKinds]),
        // A reminder for a shift since called off says nothing true any more.
        // Nor does one the person has since declined. A reminder sent after a decline (assigned again) does: an old decline says nothing about it.
        or(ne(crmNotifications.kind, "volunteer_reminder"), and(isNull(volunteerSlots.cancelledAt), sql`not exists (select 1 from ${volunteerRequests} r where r.tenant_id = ${crmNotifications.tenantId}
          and r.slot_id = ${crmNotifications.volunteerSlotId} and r.user_id = ${user} and r.kind = 'decline' and r.state in ('pending', 'approved') and r.created_at >= ${crmNotifications.createdAt})`))))
      .orderBy(desc(crmNotifications.createdAt), desc(crmNotifications.id)).limit(50);
    return rows.filter((row) => row.shift !== null || row.team !== null);
  });
}

export async function ministryFeed(db: Database, user: string, workspace: string): Promise<{ items: FeedItem[]; unread: number }> {
  const tenant = z.uuid().parse(workspace), root = `/workspaces/${tenant}`;
  // Membership first: someone outside the ministry is refused, not shown an empty list.
  await withTenant(db, user, tenant, "workspace:read", async () => undefined);
  // The task list is the newest twenty; its own count covers the older unread ones, so the bell stays right.
  let olderTasks = 0;
  const lists = await Promise.all([
    orNone(async () => { const tasks = await listTaskNotices(db, user, tenant); olderTasks = Math.max(0, tasks.unread - tasks.items.filter((item) => !item.readAt).length); return tasks.items.map((item): FeedItem => {
      const giving = "givingReminder" in item ? item.givingReminder : undefined;
      return { source: giving ? "giving" : "task", id: item.id, kind: giving ? "giving_reminder" : item.kind, subject: giving ? giving.dueOn : item.taskTitle, actorName: item.actorName,
        automatic: !giving && item.kind === "task_assigned" && item.actorUserId === null,
        createdAt: item.createdAt.toISOString(), unread: !item.readAt, href: giving ? `${root}/giving/recurring` : `${root}/crm/tasks?assignee=me&status=all&task=${item.taskId}` };
    }); }),
    orNone(async () => (await rosterNotices(db, user, tenant)).map((row): FeedItem => ({ source: "roster", id: row.id, kind: row.kind, subject: row.shift ?? row.team, actorName: row.actor,
      createdAt: row.createdAt.toISOString(), unread: !row.readAt, href: row.kind === "serving_unavailable" ? `${root}/volunteers?tab=requests` : `${root}/volunteers` }))),
    orNone(async () => (await listOwnershipNotifications(db, user, tenant)).items.map((item): FeedItem => ({ source: "ownership", id: item.id, kind: item.kind, subject: null, actorName: null,
      createdAt: item.createdAt.toISOString(), unread: !item.readAt, href: `${root}/settings` }))),
    orNone(async () => (await listDocNotices(db, user, tenant)).items.map((item): FeedItem => ({ source: "doc", id: item.id, kind: item.kind, subject: item.docTitle, actorName: item.actorName,
      createdAt: item.createdAt, unread: !item.readAt, href: `${root}/docs/${item.docId}${item.pageId ? `?page=${item.pageId}` : ""}` }))),
    orNone(async () => (await listApprovalNotices(db, user, tenant, socialRouteDeps())).notices.map((item): FeedItem => ({ source: "social", id: item.id, kind: item.kind, subject: null, actorName: null,
      createdAt: item.createdAt, unread: !item.read, href: item.kind === "release_failed" ? `${root}/social/accounts` : item.kind === "requested" ? `${root}/social/planner?view=calendar&waiting=1&approval=${item.approvalId}` : `${root}/social/publish` }))),
    orNone(async () => (await referralNotices(db, user, tenant) as { id: string; referralId: string; kind: string; createdAt: string; readAt: string | null }[] | null ?? []).map((item): FeedItem => ({
      source: "referral", id: item.id, kind: item.kind, subject: null, actorName: null, createdAt: new Date(item.createdAt).toISOString(), unread: !item.readAt, href: `${root}/connect/referrals/${item.referralId}` }))),
    orNone(() => bookingNotices(db, user, tenant, root)),
    orNone(() => intakeNotices(db, user, tenant, root)),
    orNone(() => automaticStepNotices(db, user, tenant, root)),
    // Changes to events the person is registered for in this ministry.
    (await eventFeed(db, user)).filter((item) => item.tenantId === tenant).map((item): FeedItem => ({ source: item.source, id: item.id, kind: item.kind, subject: item.subject, actorName: null, createdAt: item.createdAt, unread: item.unread, href: item.href })),
  ]);
  const items = newestFirst(lists.flat());
  return { items, unread: items.filter((item) => item.unread).length + olderTasks };
}

/** Marks one notice, or everything listed, read through its own source. Each call checks the person's right again. */
export async function readMinistryFeed(db: Database, user: string, workspace: string, body: unknown): Promise<{ ok: true }> {
  const tenant = z.uuid().parse(workspace), input = feedReadInput.parse(body);
  await withTenant(db, user, tenant, "workspace:read", async () => undefined);
  const targets = "all" in input ? (await ministryFeed(db, user, tenant)).items.filter((item) => item.unread) : [input];
  const of = (source: FeedItem["source"]) => targets.filter((item) => item.source === source).map((item) => item.id);
  const uuids = (ids: string[]) => ids.filter((value) => z.uuid().safeParse(value).success);
  const tasks = [...of("task"), ...of("giving")];
  if (tasks.length || "all" in input) await markTaskNotices(db, user, tenant, "all" in input ? "all" : tasks).catch((error: unknown) => { if (!(error instanceof AccessError)) throw error; });
  const roster = uuids(of("roster"));
  if (roster.length) await withTenant(db, user, tenant, "workspace:read", (tx, id) => tx.update(crmNotifications).set({ readAt: new Date() })
    .where(and(eq(crmNotifications.tenantId, id), eq(crmNotifications.recipientUserId, user), inArray(crmNotifications.kind, [...rosterNoticeKinds]), inArray(crmNotifications.id, roster), isNull(crmNotifications.readAt))));
  const ownership = uuids(of("ownership"));
  if (ownership.length) await markOwnershipNotifications(db, user, tenant, ownership);
  const docs = uuids(of("doc"));
  if (docs.length) await markDocNotices(db, user, tenant, { ids: docs.slice(0, 50) });
  const booked = uuids(of("booking"));
  if (booked.length) await readBookingNotices(db, user, tenant, booked);
  const plan = uuids(of("plan"));
  if (plan.length) await readIntakeNotices(db, user, tenant, plan);
  if (of("automation").length) await readAutomaticStepNotices(db, user, tenant, of("automation"));
  const eventIds = uuids([...of("event"), ...of("file")]);
  if (eventIds.length) await readEventNotices(db, user, eventIds);
  for (const id of uuids(of("social"))) await markApprovalNoticeRead(db, user, tenant, id, socialRouteDeps());
  for (const id of uuids(of("referral"))) await referralNotices(db, user, tenant, id);
  return { ok: true };
}
