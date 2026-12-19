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
import { ministryHomeOverview, type OverviewFocus } from "@/server/home-overview";
import { HomeCalendarPhone } from "@/components/home/home-calendar-phone";
import type { FocusRow } from "@/components/home/home-focus";
import { uuidInput } from "@/lib/contact-input";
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
  // The unified phone: the day's schedule as in Today (events and due tasks); the Office calendar stays for desktop and behind "Connect calendar" in the ••• sheet.
  const home = await ministryHomeOverview(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  const format = await getFormatter(), t = await getTranslations("MinistryHome"), d = await getTranslations("MinistryHome.dashboard");
  const timeZone = home?.timeZone ?? "UTC";
  const when = (row: OverviewFocus) => row.at === null ? "" : row.allDay ? format.dateTime(new Date(`${row.at}T12:00:00Z`), { month: "short", day: "numeric", timeZone: "UTC" })
    : format.dateTime(new Date(row.at), row.overdue ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone } : { hour: "numeric", minute: "2-digit", timeZone });
  const rows: FocusRow[] = (home?.focus ?? []).map((row) => ({ id: row.id, kind: row.kind, title: row.title, overdue: row.overdue, href: row.href, time: row.kind === "event" && row.at ? when(row) : undefined,
    meta: row.overdue ? t("focusOverdue", { when: when(row) }) : row.kind === "event" ? t("focusEvent", { when: when(row) }) : row.allDay ? t("focusToday") : t("focusDue", { when: when(row) }) }));
  return <HomeCalendarPhone date={format.dateTime(new Date(), { weekday: "long", month: "long", day: "numeric", timeZone })} rows={rows} calendar={calendar}
    sheet={{ tenantId, open: t("open"), complete: t("markComplete"), event: d("event"), today: t("focusToday") }}
    addEventHref={calendarAddEventHref(tenantId, workspace.role)} />;
}
