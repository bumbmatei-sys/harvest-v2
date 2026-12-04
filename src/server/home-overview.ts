import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { campaigns, campaignTasks, communities, contacts, crmTasks, workspaces } from "../db/schema";
import { uuidInput } from "../lib/contact-input";
import { dayKey } from "../lib/event-view";
import { can, type Permission } from "../lib/permissions";
import { timeZoneOrDefault } from "../lib/time-zone";
import { communitiesEnabled } from "./communities-mode";
import { listNotifications } from "./crm-tasks";
import { eventsEnabled } from "./events";
import { canAccessFeature, featureAccessFor } from "./feature-access";
import { fundraisingEnabled } from "./fundraising";
import { withTenant } from "./tenancy";

/**
 * Whether the member (role token `access`) may read with `permission` in `tenant`: the capability, plus a collaborator's area grant at the level
 * the tenant transaction itself demands (`featureAccessFor`, as in `withTenant`), so a block shows exactly when the module's own page opens.
 */
export function mayRead(tenant: string, access: string, permission: Permission) {
  if (!can(access, permission)) return false;
  const feature = featureAccessFor(permission);
  return !feature || canAccessFeature(tenant, { tenantId: tenant, access }, feature.key, feature.level);
}

/** Switches the overview reads: module activation flags that also hide the module's own pages. */
export type OverviewSwitches = { communities: boolean; events: boolean; giving: boolean };
export type OverviewBlocks = { communities: boolean; contacts: boolean; giving: boolean; notifications: boolean; crmTasks: boolean; campaignTasks: boolean; events: boolean };
/**
 * Which blocks of the ministry Home overview this member may see. Each block needs the read permission (and a collaborator's area grant) of the
 * module it comes from, and its module switched on, exactly like the module's own pages: a viewer without contacts:read gets no Contacts figure.
 */
export function overviewBlocks(may: (permission: Permission) => boolean, on: OverviewSwitches): OverviewBlocks {
  const tasks = may("tasks:read");
  return {
    communities: on.communities && may("communities:read"),
    contacts: may("contacts:read"),
    // The giving ledger is read where the dashboard already reads it: the fundraising module on, and the right to record gifts.
    giving: on.giving && may("giving:record"),
    notifications: tasks,
    crmTasks: tasks,
    campaignTasks: may("campaigns:read"),
    events: on.events && may("communities:read"),
  };
}

export type OverviewCommunity = { id: string; name: string };
export type OverviewGiving = { currency: string; totalCents: string; gifts: number };
export type OverviewFocus = { id: string; kind: "task" | "campaignTask" | "event"; title: string; at: string | null; allDay: boolean; overdue: boolean; href: string };
export type OverviewNotification = { id: string; kind: "task_assigned" | "task_due" | "task_overdue"; taskId: string | null; taskTitle: string; actorName: string | null; createdAt: string; unread: boolean };
/** Absent keys are blocks this member may not see; an empty list or zero is shown as such (or hidden by the page when empty). */
export type MinistryHomeOverview = {
  timeZone: string;
  communities?: OverviewCommunity[];
  contacts?: number;
  giving?: OverviewGiving | null;
  notifications?: { items: OverviewNotification[]; unread: number };
  focus?: OverviewFocus[];
};
const focusLimit = 5, communityLimit = 8, noticeLimit = 3;

/**
 * Ministry Home overview (Harvest Mobile M3): one read for the phone Home's Overview section. Every figure runs in the member's own tenant
 * transaction (RLS) behind that module's read permission; nothing here writes except the existing CRM notification read, which tops up the
 * caller's own due-task notices as the bell does. No new tables.
 */
export async function ministryHomeOverview(db: Database, actor: string, workspace: string, now = new Date()): Promise<MinistryHomeOverview> {
  const tenantId = uuidInput.parse(workspace);
  const switches: OverviewSwitches = { communities: communitiesEnabled(), events: eventsEnabled(), giving: fundraisingEnabled() };
  const { home, blocks } = await withTenant(db, actor, tenantId, "workspace:read", async (tx, tenant, _role, access) => {
    const blocks = overviewBlocks((permission) => mayRead(tenant, access, permission), switches);
    const [ministry] = await tx.select({ tz: workspaces.timeZone }).from(workspaces).where(eq(workspaces.tenantId, tenant));
    const timeZone = timeZoneOrDefault(ministry?.tz);
    const today = dayKey(now.toISOString(), timeZone);
    const root = `/workspaces/${tenant}`;
    const home: MinistryHomeOverview = { timeZone };
    if (blocks.communities) {
      home.communities = await tx.select({ id: communities.id, name: communities.name }).from(communities)
        // Archived communities are left out; drafts stay, since staff may still be setting them up.
        .where(and(eq(communities.tenantId, tenant), ne(communities.status, "archived"))).orderBy(asc(communities.createdAt), asc(communities.id)).limit(communityLimit);
    }
    if (blocks.contacts) {
      const [row] = await tx.select({ n: sql<number>`count(*)::int` }).from(contacts).where(and(eq(contacts.tenantId, tenant), isNull(contacts.erasedAt)));
      home.contacts = row?.n ?? 0;
    }
    if (blocks.giving) {
      // Net of reversals; a gift counts once unless it was reversed. The currency with the most gifts is shown.
      const { rows } = await tx.execute<{ currency: string; total: string; gifts: number }>(sql`
        select l.currency, sum(l.amount_cents)::text as total,
          count(*) filter (where l.kind='gift' and not exists (select 1 from public.giving_ledger_entries r
            where r.tenant_id=l.tenant_id and r.kind='reversal' and r.correction_of=l.id))::int as gifts
        from public.giving_ledger_entries l where l.tenant_id=${tenant}::uuid
        group by 1 order by 3 desc, 1 limit 1`);
      home.giving = rows[0] ? { currency: rows[0].currency, totalCents: rows[0].total, gifts: rows[0].gifts } : null;
    }
    const focus: OverviewFocus[] = [];
    if (blocks.crmTasks) {
      const due = await tx.select({ id: crmTasks.id, title: crmTasks.title, due: crmTasks.dueAt }).from(crmTasks)
        .where(and(eq(crmTasks.tenantId, tenant), eq(crmTasks.assigneeUserId, actor), eq(crmTasks.status, "open"), isNull(crmTasks.archivedAt),
          sql`(${crmTasks.dueAt} at time zone ${timeZone})::date <= ${today}::date`))
        .orderBy(asc(crmTasks.dueAt), asc(crmTasks.id)).limit(focusLimit);
      for (const row of due) focus.push({ id: row.id, kind: "task", title: row.title, at: row.due?.toISOString() ?? null, allDay: false,
        overdue: row.due !== null && row.due.getTime() < now.getTime(), href: `${root}/crm/tasks?assignee=me` });
    }
    if (blocks.campaignTasks) {
      const due = await tx.select({ id: campaignTasks.id, title: campaignTasks.title, due: campaignTasks.dueDate, campaignId: campaignTasks.campaignId }).from(campaignTasks)
        .innerJoin(campaigns, and(eq(campaigns.tenantId, campaignTasks.tenantId), eq(campaigns.id, campaignTasks.campaignId)))
        .where(and(eq(campaignTasks.tenantId, tenant), eq(campaignTasks.assigneeId, actor), ne(campaignTasks.status, "done"), isNull(campaigns.archivedAt),
          sql`${campaignTasks.dueDate} <= ${today}::date`))
        .orderBy(asc(campaignTasks.dueDate), asc(campaignTasks.id)).limit(focusLimit);
      for (const row of due) focus.push({ id: row.id, kind: "campaignTask", title: row.title, at: row.due, allDay: true, overdue: row.due !== null && row.due < today,
        href: `${root}/campaigns/${row.campaignId}` });
    }
    if (blocks.events) {
      const { rows: [row] } = await tx.execute<{ result: { id: string; title: string; startsAt: string; timeZone: string }[] | null }>(sql`
        select public.workspace_event_chart(${tenant}::uuid,null::uuid,${now.toISOString()}::timestamptz) as result`);
      for (const event of row?.result ?? []) if (dayKey(event.startsAt, timeZone) === today) {
        focus.push({ id: event.id, kind: "event", title: event.title, at: event.startsAt, allDay: false, overdue: false, href: `${root}/events/${event.id}` });
      }
    }
    if (blocks.crmTasks || blocks.campaignTasks || blocks.events) {
      // Overdue first, then by time; at most five rows (the prototype's card stays short).
      home.focus = focus.sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.at ?? "").localeCompare(b.at ?? "")).slice(0, focusLimit);
    }
    return { home, blocks };
  });
  if (blocks.notifications) {
    const { items, unread } = await listNotifications(db, actor, tenantId);
    home.notifications = { unread, items: items.slice(0, noticeLimit).map((item) => ({ id: item.id, kind: item.kind as OverviewNotification["kind"], taskId: item.taskId,
      taskTitle: item.taskTitle, actorName: item.actorName, createdAt: item.createdAt.toISOString(), unread: item.readAt === null })) };
  }
  return home;
}
