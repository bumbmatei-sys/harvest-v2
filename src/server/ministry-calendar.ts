import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { campaigns, crmTasks, workspaces } from "@/db/schema";
import { dayKey } from "@/lib/event-view";
import { timeZoneOrDefault, zonedIsoDate } from "@/lib/time-zone";
import { uuidInput } from "@/lib/contact-input";
import { AccessError } from "@/server/permissions";
import { withTenant } from "@/server/tenancy";
import { listEventsByWindow, eventsEnabled } from "@/server/events";
import { communitiesEnabled } from "@/server/communities-mode";
import { fundraisingEnabled } from "@/server/fundraising";
import { mayRead, overviewBlocks } from "@/server/home-overview";

/** One thing on the ministry's own calendar. `start` is an instant, or a plain day (YYYY-MM-DD) when `allDay`. */
export type CalendarEntry = { id: string; kind: "event" | "task"; title: string; start: string; end: string | null; allDay: boolean; href: string; draft: boolean };

const perKind = 500;
/** The events list answers at most this many for one window, earliest first. */
const eventPage = 100, weekMs = 7 * 86_400_000;

/**
 * The desktop Calendar without any outside account: the ministry's events and the person's own dated tasks between `from` and `to`, with the same
 * access rules as the phone Calendar (scheduled posts are read by the browser from the planner, which has its own rules).
 */
export async function ministryCalendar(db: Database, actor: string, workspace: string, from: Date, to: Date): Promise<{ timeZone: string; entries: CalendarEntry[]; /** A read hit its limit, so something in the window may be missing. */ truncated: boolean }> {
  const tenantId = uuidInput.parse(workspace), root = `/workspaces/${tenantId}`;
  const switches = { communities: communitiesEnabled(), events: eventsEnabled(), giving: fundraisingEnabled() };
  const own = await withTenant(db, actor, tenantId, "workspace:read", async (tx, tenant, _role, access) => {
    const blocks = overviewBlocks((permission) => mayRead(tenant, access, permission), switches);
    const [ministry] = await tx.select({ tz: workspaces.timeZone }).from(workspaces).where(eq(workspaces.tenantId, tenant));
    const timeZone = timeZoneOrDefault(ministry?.tz), first = dayKey(from.toISOString(), timeZone), last = dayKey(to.toISOString(), timeZone);
    const entries: CalendarEntry[] = [];
    let truncated = false;
    if (blocks.crmTasks) {
      const rows = await tx.select({ id: crmTasks.id, title: crmTasks.title, due: crmTasks.dueAt }).from(crmTasks)
        .where(and(eq(crmTasks.tenantId, tenant), isNull(crmTasks.campaignId), eq(crmTasks.assigneeUserId, actor), ne(crmTasks.status, "done"), isNull(crmTasks.archivedAt),
          sql`${crmTasks.dueAt} >= ${from.toISOString()}::timestamptz and ${crmTasks.dueAt} < ${to.toISOString()}::timestamptz`))
        .orderBy(asc(crmTasks.dueAt), asc(crmTasks.id)).limit(perKind + 1);
      if (rows.length > perKind) { truncated = true; rows.length = perKind; }
      for (const row of rows) entries.push({ id: row.id, kind: "task", title: row.title, start: row.due!.toISOString(), end: null, allDay: false, href: `${root}/crm/tasks?assignee=me`, draft: false });
    }
    if (blocks.campaignTasks) {
      // A campaign task is due on a day, which is the ministry's day.
      const rows = await tx.select({ id: crmTasks.id, title: crmTasks.title, due: crmTasks.dueAt, campaignId: campaigns.id }).from(crmTasks)
        .innerJoin(campaigns, and(eq(campaigns.tenantId, crmTasks.tenantId), eq(campaigns.id, crmTasks.campaignId)))
        .where(and(eq(crmTasks.tenantId, tenant), eq(crmTasks.assigneeUserId, actor), ne(crmTasks.status, "done"), isNull(crmTasks.archivedAt), isNull(campaigns.archivedAt),
          sql`(${crmTasks.dueAt} at time zone ${timeZone})::date between ${first}::date and ${last}::date`))
        .orderBy(asc(crmTasks.dueAt), asc(crmTasks.id)).limit(perKind + 1);
      if (rows.length > perKind) { truncated = true; rows.length = perKind; }
      for (const row of rows) entries.push({ id: row.id, kind: "task", title: row.title, start: zonedIsoDate(row.due!, timeZone), end: null, allDay: true, href: `${root}/campaigns/${row.campaignId}`, draft: false });
    }
    return { timeZone, entries, truncated, events: blocks.events };
  });
  if (own.events) {
    // Week by week, so a busy month is not cut at the list's limit, all weeks in one read; an event that crosses two weeks is kept once.
    const windows = [];
    for (let start = from.getTime(); start < to.getTime(); start += weekMs) windows.push({ from: new Date(start).toISOString(), to: new Date(Math.min(start + weekMs, to.getTime())).toISOString() });
    const weeks = windows.length ? await listEventsByWindow(db, actor, tenantId, windows).catch((error: unknown) => { if (error instanceof AccessError) return []; throw error; }) : [];
    const seen = new Set<string>();
    for (const events of weeks) {
      if (events.length >= eventPage) own.truncated = true;
      for (const event of events) {
        if (seen.has(event.id)) continue;
        seen.add(event.id);
        if (event.status !== "cancelled") own.entries.push({ id: event.id, kind: "event", title: event.title, start: event.startsAt, end: event.endsAt, allDay: false, href: `${root}/events/${event.id}`, draft: event.status === "draft" });
      }
    }
  }
  return { timeZone: own.timeZone, entries: own.entries, truncated: own.truncated };
}
