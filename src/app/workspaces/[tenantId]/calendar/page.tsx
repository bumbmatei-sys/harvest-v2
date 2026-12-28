import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { requireOfficeScreens } from "@/server/office-gate";
import { socialPublishGateOpen } from "@/server/social-publish-gate";
import { AccessError, can } from "@/server/permissions";
import { getFormatter } from "next-intl/server";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { calendarAddEventHref } from "@/server/home-calendar";
import { formatClock } from "@/lib/clock";
import { clockLocale } from "@/server/clock-locale";
import { ministryHomeOverview, type OverviewFocus } from "@/server/home-overview";
import { HomeCalendarPhone } from "@/components/home/home-calendar-phone";
import type { FocusRow } from "@/components/home/home-focus";
import { uuidInput } from "@/lib/contact-input";
import { dayKey } from "@/lib/event-view";
import { timeZoneOrDefault } from "@/lib/time-zone";
import { AccessState } from "@/components/access-state";
import { OfficeCalendar } from "@/components/office/calendar/calendar";
import { MinistryCalendar } from "@/components/office/calendar/ministry-calendar";
import { ministryCalendar } from "@/server/ministry-calendar";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("OfficeCalendar");
  return { title: t("pageTitle") };
}

// Office Calendar screen. 404 before any session work while the non-production Office gate is closed; owner and admin only (neutral answer for everyone else).
// Events are fetched by the browser from the Office routes for the signed-in person's own connection; this page reads no calendar content.
// The social overlay is offered only to people who may use the social planner while its own gate is open.
export default async function CalendarPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ connect?: string; show?: string; date?: string }> }) {
  requireOfficeScreens();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "office:calendar")) return <AccessState />;
  const posts = socialPublishGateOpen() && can(workspace.role, "social:schedule");
  if (!unifiedNavEnabled()) return <OfficeCalendar tenantId={tenantId} socialOverlay={posts} />;
  // Without a connected account the wide screen shows the ministry's own calendar; "?connect=1" is the quiet way to the connect step.
  const query = await searchParams, view = query.show === "week" ? "week" as const : "month" as const;
  const asked = query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date) && !Number.isNaN(Date.parse(`${query.date}T00:00:00Z`)) ? query.date : null;
  // The unified phone: what is coming (overdue, today and later dated tasks, the next events); the Office calendar stays for desktop and behind "Connect calendar" in the ••• sheet.
  const now = new Date();
  // The ministry's zone comes with the ministry read above, so what is coming and the calendar's own read can run side by side: each waits for
  // the database once for every query, one after another, and the page no longer waits for one and then the other.
  const timeZone = timeZoneOrDefault(workspace.timeZone);
  // The month grid (or week) around the chosen day, a day wider on both sides so no time zone loses an edge.
  const chosen = asked ?? dayKey(now.toISOString(), timeZone), at = Date.parse(`${chosen}T12:00:00Z`), dayMs = 86_400_000;
  const monthStart = Date.parse(`${chosen.slice(0, 7)}-01T00:00:00Z`);
  const from = new Date(view === "month" ? monthStart - 8 * dayMs : at - 8 * dayMs), to = new Date(view === "month" ? monthStart + 45 * dayMs : at + 8 * dayMs);
  const refused = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const [home, own] = await Promise.all([
    ministryHomeOverview(getDb(), session.user.id, tenantId, now, { schedule: true }).catch(refused),
    query.connect === "1" ? null : ministryCalendar(getDb(), session.user.id, tenantId, from, to).catch(refused),
  ]);
  const format = await getFormatter(), t = await getTranslations("MinistryHome"), d = await getTranslations("MinistryHome.dashboard");
  const today = dayKey(now.toISOString(), timeZone), tomorrow = dayKey(new Date(now.getTime() + 86_400_000).toISOString(), timeZone), week = dayKey(new Date(now.getTime() + 6 * 86_400_000).toISOString(), timeZone);
  const clocks = await clockLocale(session.user.id);
  // "Today · 14:00", "Tomorrow · 10:30", "Sunday · 11:00", "Jan 5 · 11:00"; a campaign task has a day and no time.
  const when = (row: OverviewFocus) => {
    if (row.at === null) return "";
    const at = new Date(row.allDay ? `${row.at}T12:00:00Z` : row.at), zone = row.allDay ? "UTC" : timeZone, key = row.allDay ? row.at : dayKey(row.at, timeZone);
    const day = row.overdue || key < today || key > week ? format.dateTime(at, { month: "short", day: "numeric", timeZone: zone })
      : key === today ? t("focusToday") : key === tomorrow ? t("calendarTab.tomorrow") : format.dateTime(at, { weekday: "long", timeZone: zone });
    return row.allDay ? day : `${day} · ${formatClock(at, clocks, timeZone)}`;
  };
  const rows: FocusRow[] = (home?.focus ?? []).map((row) => ({ id: row.id, kind: row.kind, title: row.title, overdue: row.overdue, href: row.href, updatedAt: row.updatedAt,
    meta: row.overdue ? t("focusOverdue", { when: when(row) }) : when(row) }));
  const addEventHref = calendarAddEventHref(tenantId, workspace.role);
  const calendar = <OfficeCalendar tenantId={tenantId} socialOverlay={posts} unconnected={own && <MinistryCalendar tenantId={tenantId} entries={own.entries} truncated={own.truncated} timeZone={own.timeZone} view={view} day={chosen} from={from.toISOString()} to={to.toISOString()} posts={posts} addEventHref={addEventHref} />} />;
  return <HomeCalendarPhone rows={rows} calendar={calendar} sheet={{ tenantId, open: t("open"), complete: t("markComplete"), event: d("event"), today: t("focusToday") }}
    addEventHref={addEventHref} addTaskHref={can(workspace.role, "tasks:write") ? `/workspaces/${tenantId}/crm/tasks?create=task` : null} />;
}
