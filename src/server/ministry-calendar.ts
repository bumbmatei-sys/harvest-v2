import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { campaigns, crmTasks, workspaces } from "@/db/schema";
import { dayKey } from "@/lib/event-view";
import { timeZoneOrDefault } from "@/lib/time-zone";
import { uuidInput } from "@/lib/contact-input";
import { AccessError } from "@/server/permissions";
import { withTenant } from "@/server/tenancy";
import { listEvents, eventsEnabled } from "@/server/events";
import { communitiesEnabled } from "@/server/communities-mode";
import { fundraisingEnabled } from "@/server/fundraising";
import { campaignDay, mayRead, overviewBlocks } from "@/server/home-overview";

/** One thing on the ministry's own calendar. `start` is an instant, or a plain day (YYYY-MM-DD) when `allDay`. */
export type CalendarEntry = { id: string; kind: "event" | "task"; title: string; start: string; end: string | null; allDay: boolean; href: string; draft: boolean };

const perKind = 500;

/**
 * The desktop Calendar without any outside account: the ministry's events and the person's own dated tasks between `from` and `to`, with the same
 * access rules as the phone Calendar (scheduled posts are read by the browser from the planner, which has its own rules).
 */
export async function ministryCalendar(db: Database, actor: string, workspace: string, from: Date, to: Date): Promise<{ timeZone: string; entries: CalendarEntry[] }> {
  const tenantId = uuidInput.parse(workspace), root = `/workspaces/${tenantId}`;
  const switches = { communities: communitiesEnabled(), events: eventsEnabled(), giving: fundraisingEnabled() };
  const own = await withTenant(db, actor, tenantId, "workspace:read", async (tx, tenant, _role, access) => {
    const blocks = overviewBlocks((permission) => mayRead(tenant, access, permission), switches);
    const [ministry] = await tx.select({ tz: workspaces.timeZone }).from(workspaces).where(eq(workspaces.tenantId, tenant));
    const timeZone = timeZoneOrDefault(ministry?.tz), first = dayKey(from.toISOString(), timeZone), last = dayKey(to.toISOString(), timeZone);
    const entries: CalendarEntry[] = [];
    if (blocks.crmTasks) {
      const rows = await tx.select({ id: crmTasks.id, title: crmTasks.title, due: crmTasks.dueAt }).from(crmTasks)
        .where(and(eq(crmTasks.tenantId, tenant), isNull(crmTasks.campaignId), eq(crmTasks.assigneeUserId, actor), ne(crmTasks.status, "done"), isNull(crmTasks.archivedAt),
          sql`${crmTasks.dueAt} >= ${from.toISOString()}::timestamptz and ${crmTasks.dueAt} < ${to.toISOString()}::timestamptz`))
        .orderBy(asc(crmTasks.dueAt), asc(crmTasks.id)).limit(perKind);
      for (const row of rows) entries.push({ id: row.id, kind: "task", title: row.title, start: row.due!.toISOString(), end: null, allDay: false, href: `${root}/crm/tasks?assignee=me`, draft: false });
    }
    if (blocks.campaignTasks) {
      const rows = await tx.select({ id: crmTasks.id, title: crmTasks.title, due: campaignDay, campaignId: campaigns.id }).from(crmTasks)
        .innerJoin(campaigns, and(eq(campaigns.tenantId, crmTasks.tenantId), eq(campaigns.id, crmTasks.campaignId)))
        .where(and(eq(crmTasks.tenantId, tenant), eq(crmTasks.assigneeUserId, actor), ne(crmTasks.status, "done"), isNull(crmTasks.archivedAt), isNull(campaigns.archivedAt),
          sql`${campaignDay}::date >= ${first}::date and ${campaignDay}::date <= ${last}::date`))
        .orderBy(asc(campaignDay), asc(crmTasks.id)).limit(perKind);
      for (const row of rows) entries.push({ id: row.id, kind: "task", title: row.title, start: row.due!, end: null, allDay: true, href: `${root}/campaigns/${row.campaignId}`, draft: false });
    }
    return { timeZone, entries, events: blocks.events };
  });
  if (own.events) {
    const events = await listEvents(db, actor, tenantId, { from: from.toISOString(), to: to.toISOString() }).catch((error: unknown) => { if (error instanceof AccessError) return []; throw error; });
    for (const event of events) if (event.status !== "cancelled") own.entries.push({ id: event.id, kind: "event", title: event.title, start: event.startsAt, end: event.endsAt, allDay: false, href: `${root}/events/${event.id}`, draft: event.status === "draft" });
  }
  return { timeZone: own.timeZone, entries: own.entries };
}
