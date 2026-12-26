import { and, asc, eq, isNull, ne, sql, lte } from "drizzle-orm";
import type { Database } from "../db/client";
import { campaigns, communities, contacts, crmTasks, taskProjects, workspaces } from "../db/schema";
import { uuidInput } from "../lib/contact-input";
import { dayKey } from "../lib/event-view";
import { can, type Permission } from "../lib/permissions";
import { timeZoneOrDefault, zonedEndOfDay, zonedIsoDate } from "../lib/time-zone";
import { communitiesEnabled } from "./communities-mode";
import { communityPictureSrc } from "./community-pictures";
import { listNotifications } from "./crm-tasks";
import { eventsEnabled, listEvents } from "./events";
import { upcomingRange } from "./event-page";
import { canAccessFeature, featureAccessFor } from "./feature-access";
import { fundraisingEnabled } from "./fundraising";
import { withTenant } from "./tenancy";
import { givingLedgerOnce } from "./giving-ledger-once";
import { churchDirectoryListingEnabled, readChurchListing } from "./church-directory";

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

/** `picture`: the community picture's image address (0188), or null (initials). */
export type OverviewCommunity = { id: string; name: string; picture: string | null };
/**
 * A weekly trend for a figure card, oldest week first (weeks start on Monday in the ministry's time zone). A week before the ministry existed is
 * null, so the line starts where the data does; nothing missing is ever drawn as zero.
 */
export type OverviewTrend = { week: string; value: number | null }[];
export type OverviewGiving = { currency: string; totalCents: string; gifts: number; trend: OverviewTrend; /** Given in other currencies, each on its own. */ others?: { currency: string; totalCents: string }[] };
export type OverviewFocus = { id: string; kind: "task" | "campaignTask" | "event"; title: string; at: string | null; allDay: boolean; overdue: boolean; href: string; /** The task's project or campaign name, when it has one. */ context?: string; /** The phone Calendar only: when it was added or last edited. */ updatedAt?: string };
export type OverviewNotification = { id: string; kind: "task_assigned" | "task_due" | "task_overdue"; taskId: string | null; taskTitle: string; actorName: string | null; /** A task made by an automatic step: no person assigned it. */ automatic?: boolean; createdAt: string; unread: boolean };
/** Absent keys are blocks this member may not see; an empty list or zero is shown as such (or hidden by the page when empty). */
export type MinistryHomeOverview = {
  timeZone: string;
  communities?: OverviewCommunity[];
  contacts?: number;
  /** Contacts added each week (erased contacts left out); present with `contacts`. */
  contactsTrend?: OverviewTrend;
  giving?: OverviewGiving | null;
  notifications?: { items: OverviewNotification[]; unread: number };
  focus?: OverviewFocus[];
  /** A church's directory listing that waits for its yearly confirmation, or is hidden for want of it. Owners and admins only. */
  listing?: { hidden: boolean; since: string };
};
const focusLimit = 5, scheduleLimit = 30, communityLimit = 8;
/** Weeks in a figure card's trend line. */
export const trendWeeks = 12;
const moveDay = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
/** The Monday of `day`'s week and the `count - 1` Mondays before it, oldest first (ISO weeks, like the dashboard charts). */
export function trendWeekStarts(day: string, count = trendWeeks) {
  const monday = moveDay(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
  return Array.from({ length: count }, (_, i) => moveDay(monday, (i - count + 1) * 7));
}
/** One value per week. The series starts at the earlier of `firstWeek` (the ministry's first week) and the first week with rows (back-dated gifts,
 * for instance): from there every week is its value or a real zero, so the line has no interior gaps; weeks before it are null (not drawn). */
export function trendOf(weeks: readonly string[], firstWeek: string, values: ReadonlyMap<string, number>): OverviewTrend {
  const start = [firstWeek, ...[...values.keys()].filter((week) => weeks.includes(week))].sort()[0];
  return weeks.map((week) => ({ week, value: week < start ? null : values.get(week) ?? 0 }));
}

/**
 * Ministry Home overview (Harvest Mobile M3): one read for the phone Home's Overview section. Every figure runs in the member's own tenant
 * transaction (RLS) behind that module's read permission; nothing here writes except the existing CRM notification read, which tops up the
 * caller's own due-task notices as the bell does. No new tables. `schedule` (the phone Calendar) also takes what is coming: the member's later dated
 * tasks and the next published events, read behind the same permissions, with a longer list.
 */
export async function ministryHomeOverview(db: Database, actor: string, workspace: string, now = new Date(), { schedule = false } = {}): Promise<MinistryHomeOverview> {
  const tenantId = uuidInput.parse(workspace);
  const switches: OverviewSwitches = { communities: communitiesEnabled(), events: eventsEnabled(), giving: fundraisingEnabled() };
  const { home, blocks, listed } = await withTenant(db, actor, tenantId, "workspace:read", async (tx, tenant, role, access) => {
    const blocks = overviewBlocks((permission) => mayRead(tenant, access, permission), switches);
    const [ministry] = await tx.select({ tz: workspaces.timeZone, createdAt: workspaces.createdAt, audience: workspaces.audience }).from(workspaces).where(eq(workspaces.tenantId, tenant));
    const timeZone = timeZoneOrDefault(ministry?.tz);
    const today = dayKey(now.toISOString(), timeZone);
    const root = `/workspaces/${tenant}`;
    const home: MinistryHomeOverview = { timeZone };
    const weeks = trendWeekStarts(today), firstWeek = trendWeekStarts(dayKey((ministry?.createdAt ?? now).toISOString(), timeZone), 1)[0];
    const weekly = async (query: ReturnType<typeof sql>) =>
      new Map((await tx.execute<{ week: string; n: string }>(query)).rows.map((row) => [row.week, Number(row.n)] as const));
    if (blocks.communities) {
      const rows = await tx.select({ id: communities.id, name: communities.name, pictureFileId: communities.pictureFileId }).from(communities)
        // Archived communities are left out; drafts stay, since staff may still be setting them up.
        .where(and(eq(communities.tenantId, tenant), ne(communities.status, "archived"), isNull(communities.archivedAt))).orderBy(asc(communities.createdAt), asc(communities.id)).limit(communityLimit);
      home.communities = rows.map((row) => ({ id: row.id, name: row.name, picture: communityPictureSrc(tenant, row.id, row.pictureFileId) }));
    }
    if (blocks.contacts) {
      const [row] = await tx.select({ n: sql<number>`count(*)::int` }).from(contacts).where(and(eq(contacts.tenantId, tenant), isNull(contacts.erasedAt)));
      home.contacts = row?.n ?? 0;
      home.contactsTrend = trendOf(weeks, firstWeek, await weekly(sql`
        select date_trunc('week', created_at at time zone ${timeZone})::date::text as week, count(*)::text as n from public.contacts
        where tenant_id=${tenant}::uuid and erased_at is null and created_at >= (${weeks[0]}::timestamp at time zone ${timeZone}) group by 1`));
    }
    if (blocks.giving) {
      // Net of reversals; a gift counts once unless it was reversed. The currency with the most gifts is shown.
      const { rows } = await tx.execute<{ currency: string; total: string; gifts: number }>(sql`
        select l.currency, sum(l.amount_cents)::text as total,
          count(*) filter (where l.kind='gift' and not exists (select 1 from public.giving_ledger_entries r
            where r.tenant_id=l.tenant_id and r.kind='reversal' and r.correction_of=l.id))::int as gifts
        from public.giving_ledger_entries l where l.tenant_id=${tenant}::uuid
        group by 1 order by 3 desc, 1`);
      if (rows[0]) {
        // Net given each week in the shown currency, on the day each entry counts (giving-day.ts). The ledger is read once (givingLedgerOnce):
        // joined to itself directly, the row check ran for every pair of rows (0.25 s for 30 gifts, growing with the square).
        const trend = trendOf(weeks, firstWeek, await weekly(sql`
          with ${givingLedgerOnce(tenant)}
          select date_trunc('week', counted_on)::date::text as week, sum(amount_cents)::text as n
          from ledger where currency=${rows[0].currency} and counted_on >= ${weeks[0]}::date group by 1`));
        home.giving = { currency: rows[0].currency, totalCents: rows[0].total, gifts: rows[0].gifts, trend,
          others: rows.slice(1).filter((row) => row.total !== "0").map((row) => ({ currency: row.currency, totalCents: row.total })) };
      } else home.giving = null;
    }
    const focus: OverviewFocus[] = [];
    if (blocks.crmTasks) {
      const due = await tx.select({ id: crmTasks.id, title: crmTasks.title, due: crmTasks.dueAt, updatedAt: crmTasks.updatedAt, project: taskProjects.name }).from(crmTasks)
        .leftJoin(taskProjects, and(eq(taskProjects.tenantId, crmTasks.tenantId), eq(taskProjects.id, crmTasks.projectId)))
        .where(and(eq(crmTasks.tenantId, tenant), isNull(crmTasks.campaignId), eq(crmTasks.assigneeUserId, actor), ne(crmTasks.status, "done"), isNull(crmTasks.archivedAt),
          schedule ? sql`${crmTasks.dueAt} is not null` : sql`(${crmTasks.dueAt} at time zone ${timeZone})::date <= ${today}::date`))
        .orderBy(asc(crmTasks.dueAt), asc(crmTasks.id)).limit(schedule ? scheduleLimit : focusLimit);
      for (const row of due) focus.push({ id: row.id, kind: "task", updatedAt: row.updatedAt.toISOString(), title: row.title, at: row.due?.toISOString() ?? null, allDay: false,
        overdue: row.due !== null && row.due.getTime() < now.getTime(), href: `${root}/crm/tasks?assignee=me`, context: row.project ?? undefined });
    }
    if (blocks.campaignTasks) {
      const due = await tx.select({ id: crmTasks.id, title: crmTasks.title, due: crmTasks.dueAt, updatedAt: crmTasks.updatedAt, campaignId: campaigns.id }).from(crmTasks)
        .innerJoin(campaigns, and(eq(campaigns.tenantId, crmTasks.tenantId), eq(campaigns.id, crmTasks.campaignId)))
        .where(and(eq(crmTasks.tenantId, tenant), eq(crmTasks.assigneeUserId, actor), ne(crmTasks.status, "done"), isNull(crmTasks.archivedAt), isNull(campaigns.archivedAt),
          schedule ? sql`${crmTasks.dueAt} is not null` : lte(crmTasks.dueAt, zonedEndOfDay(today, timeZone))))
        .orderBy(asc(crmTasks.dueAt), asc(crmTasks.id)).limit(schedule ? scheduleLimit : focusLimit);
      for (const row of due) {
        const day = row.due ? zonedIsoDate(row.due, timeZone) : null;
        focus.push({ id: row.id, kind: "campaignTask", updatedAt: row.updatedAt.toISOString(), title: row.title, at: day, allDay: true, overdue: day !== null && day < today, href: `${root}/campaigns/${row.campaignId}` });
      }
    }
    // The phone Calendar reads the events list after this transaction: the chart holds only the next five.
    if (blocks.events && !schedule) {
      const { rows: [row] } = await tx.execute<{ result: { id: string; title: string; startsAt: string; timeZone: string }[] | null }>(sql`
        select public.workspace_event_chart(${tenant}::uuid,null::uuid,${now.toISOString()}::timestamptz) as result`);
      for (const event of row?.result ?? []) if (dayKey(event.startsAt, timeZone) === today) {
        focus.push({ id: event.id, kind: "event", title: event.title, at: event.startsAt, allDay: false, overdue: false, href: `${root}/events/${event.id}` });
      }
    }
    if (blocks.crmTasks || blocks.campaignTasks || blocks.events) {
      // At most five rows on Home (the prototype's card stays short); the phone Calendar keeps them all.
      home.focus = schedule ? focus.sort(byDay(timeZone)) : focus.sort(byDay(timeZone)).slice(0, focusLimit);
    }
    return { home, blocks, listed: ministry?.audience === "church" && (role === "owner" || role === "admin") };
  });
  if (!schedule && listed && churchDirectoryListingEnabled()) {
    const listing = await readChurchListing(db, actor, tenantId);
    if (listing.state === "due" && listing.expiresAt) home.listing = { hidden: false, since: new Date(Date.parse(listing.expiresAt) - 30 * 86_400_000).toISOString() };
    if (listing.state === "expired" && listing.hiddenAt) home.listing = { hidden: true, since: new Date(listing.hiddenAt).toISOString() };
  }
  if (schedule && blocks.events) {
    // The events list answers for this person exactly as the chart does (drafts only for managers, left out here).
    const coming = (await listEvents(db, actor, tenantId, upcomingRange(now.getTime()))).filter((event) => event.status === "published");
    const rows: OverviewFocus[] = coming.map((event) => ({ id: event.id, kind: "event", title: event.title, at: event.startsAt, allDay: false, overdue: false, updatedAt: event.updatedAt,
      href: `/workspaces/${tenantId}/events/${event.id}` }));
    home.focus = [...(home.focus ?? []), ...rows].sort(byDay(home.timeZone));
  }
  if (blocks.notifications) {
    const { items, unread } = await listNotifications(db, actor, tenantId);
    // Every one of the newest twenty: Home leaves out repeats of My work and then takes the newest few (lib/home-notices).
    home.notifications = { unread, items: items.map((item) => ({ id: item.id, kind: item.kind as OverviewNotification["kind"], taskId: item.taskId,
      taskTitle: item.taskTitle, actorName: item.actorName, automatic: item.kind === "task_assigned" && item.actorUserId === null, createdAt: item.createdAt.toISOString(), unread: item.readAt === null })) };
  }
  return home;
}

/** Overdue first, then the day in the ministry's zone, then the time (a campaign task has a day only and leads it). */
const byDay = (timeZone: string) => {
  const key = (row: OverviewFocus) => row.at === null ? "" : row.allDay ? row.at : `${dayKey(row.at, timeZone)}T${row.at}`;
  return (a: OverviewFocus, b: OverviewFocus) => Number(b.overdue) - Number(a.overdue) || key(a).localeCompare(key(b));
};
