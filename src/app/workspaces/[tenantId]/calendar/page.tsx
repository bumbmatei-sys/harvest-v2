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
import { listEvents } from "@/server/events";
import { upcomingRange } from "@/server/event-page";
import { ministryHomeOverview, type OverviewFocus } from "@/server/home-overview";
import { HomeCalendarPhone } from "@/components/home/home-calendar-phone";
import type { FocusRow } from "@/components/home/home-focus";
import { uuidInput } from "@/lib/contact-input";
import { dayKey } from "@/lib/event-view";
import { AccessState } from "@/components/access-state";
import { OfficeCalendar } from "@/components/office/calendar/calendar";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("OfficeCalendar");
  return { title: t("pageTitle") };
}

// Office Calendar screen. 404 before any session work while the non-production Office gate is closed; owner and admin only (neutral answer for everyone else).
// Events are fetched by the browser from the Office routes for the signed-in person's own connection; this page reads no calendar content.
// The social overlay is offered only to people who may use the social planner while its own gate is open.
export default async function CalendarPage({ params }: { params: Promise<{ tenantId: string }> }) {
  requireOfficeScreens();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "office:calendar")) return <AccessState />;
  const calendar = <OfficeCalendar tenantId={tenantId} socialOverlay={socialPublishGateOpen() && can(workspace.role, "social:schedule")} />;
  if (!unifiedNavEnabled()) return calendar;
  // The unified phone: what is coming (overdue, today and later dated tasks, the next events); the Office calendar stays for desktop and behind "Connect calendar" in the ••• sheet.
  const now = new Date();
  const home = await ministryHomeOverview(getDb(), session.user.id, tenantId, now, { schedule: true }).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  const format = await getFormatter(), t = await getTranslations("MinistryHome"), d = await getTranslations("MinistryHome.dashboard");
  const timeZone = home?.timeZone ?? "UTC";
  const today = dayKey(now.toISOString(), timeZone), tomorrow = dayKey(new Date(now.getTime() + 86_400_000).toISOString(), timeZone), week = dayKey(new Date(now.getTime() + 6 * 86_400_000).toISOString(), timeZone);
  // "Today · 2:00 PM", "Tomorrow · 10:30 AM", "Sunday · 11:00 AM", "Jan 5 · 11:00 AM"; a campaign task has a day and no time.
  const when = (row: OverviewFocus) => {
    if (row.at === null) return "";
    const at = new Date(row.allDay ? `${row.at}T12:00:00Z` : row.at), zone = row.allDay ? "UTC" : timeZone, key = row.allDay ? row.at : dayKey(row.at, timeZone);
    const day = row.overdue || key < today || key > week ? format.dateTime(at, { month: "short", day: "numeric", timeZone: zone })
      : key === today ? t("focusToday") : key === tomorrow ? t("calendarTab.tomorrow") : format.dateTime(at, { weekday: "long", timeZone: zone });
    return row.allDay ? day : `${day} · ${format.dateTime(at, { hour: "numeric", minute: "2-digit", timeZone })}`;
  };
  // Events carry their own edit time in the events list (the Home figures do not); without it they sort last under Recent.
  const edited = new Map(home?.focus?.some((row) => row.kind === "event")
    ? (await listEvents(getDb(), session.user.id, tenantId, upcomingRange(now.getTime())).catch((error: unknown) => { if (error instanceof AccessError) return []; throw error; })).map((event) => [event.id, event.updatedAt] as const)
    : []);
  const rows: FocusRow[] = (home?.focus ?? []).map((row) => ({ id: row.id, kind: row.kind, title: row.title, overdue: row.overdue, href: row.href, updatedAt: row.updatedAt ?? edited.get(row.id),
    meta: row.overdue ? t("focusOverdue", { when: when(row) }) : when(row) }));
  return <HomeCalendarPhone rows={rows} calendar={calendar} sheet={{ tenantId, open: t("open"), complete: t("markComplete"), event: d("event"), today: t("focusToday") }}
    addEventHref={calendarAddEventHref(tenantId, workspace.role)} />;
}
