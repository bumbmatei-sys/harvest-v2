import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowRight, HandCoins, LayoutDashboard, UsersRound } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { ministryHomeOverview, type OverviewFocus, type OverviewTrend } from "@/server/home-overview";
import { AccessError } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { formatMinor } from "@/lib/money";
import { AccessState } from "@/components/access-state";
import { CommunityShortcuts } from "@/components/home/community-shortcuts";
import { HomeFigures, type HomeFigure } from "@/components/home/home-figures";
import { HomeFocus, type FocusRow } from "@/components/home/home-focus";
import { HomeNotifications } from "@/components/home/home-notifications";
import { HomeRecent, type RecentRow } from "@/components/home/home-recent";
import { listRecentItems } from "@/server/recent-items";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("MinistryHome");
  return { title: t("pageTitle") };
}

/** A block heading from the prototype (`.hv-section`): muted 12px text with an optional "See all" link; no kit item. The link keeps a 44px tap area. */
function BlockHeading({ id, title, href, seeAll }: { id: string; title: string; href?: string; seeAll: string }) {
  return <div className="mb-2.5 flex min-h-6 items-center justify-between gap-2">
    <h2 id={id} className="text-muted-foreground text-xs font-normal">{title}</h2>
    {href && <Link href={href} aria-describedby={id} className="text-muted-foreground hover:text-foreground relative inline-flex min-h-8 items-center gap-[5px] rounded-md text-xs whitespace-nowrap outline-none after:absolute after:-inset-x-2 after:-inset-y-1.5 after:content-[''] focus-visible:ring-[3px] focus-visible:ring-ring/50">
      {seeAll}<ArrowRight aria-hidden="true" className="size-3.5" />
    </Link>}
  </div>;
}

/**
 * Ministry Home > Overview (Harvest Mobile M3), the Home tab's first section on phones. Layout and order from the founder's prototype
 * (`src/harvest/core.js` `home()` in bumbmatei-sys/harvest-mobile): your communities, the ministry's figures with their weekly trend lines,
 * notifications, today's focus and recently opened.
 * Every block reads through `ministryHomeOverview`, which checks each module's own read permission; a block the member may not see, or one with
 * nothing in it, is left out.
 */
export default async function MinistryHomePage({ params }: { params: Promise<{ tenantId: string }> }) {
  const t = await getTranslations("MinistryHome");
  const format = await getFormatter();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const [home, recentItems] = await Promise.all([ministryHomeOverview(getDb(), session.user.id, tenantId).catch(denied), listRecentItems(getDb(), session.user.id, tenantId).catch(denied)]);
  if (!home) return <AccessState />;
  const recent: RecentRow[] = (recentItems ?? []).map((item) => ({ key: `${item.kind}-${item.id}`, kind: item.kind, title: item.title.trim() || t("untitled"), meta: t(`recentKind.${item.kind}`), href: item.href }));
  const root = `/workspaces/${tenantId}`;
  const figures: HomeFigure[] = [];
  const line = (trend: OverviewTrend | undefined, color: string) => trend && { color, points: trend.map((point) => ({ key: point.week, value: point.value })) };
  if (home.contacts !== undefined) figures.push({ id: "contacts", label: t("contacts"), value: format.number(home.contacts, "integer"), note: t("contactsNote"), icon: UsersRound,
    trend: line(home.contactsTrend, "var(--accent-sage)") });
  if (home.giving) figures.push({ id: "giving", label: t("giving"), icon: HandCoins, note: t("givingNote", { count: home.giving.gifts }), trend: line(home.giving.trend, "var(--accent-blue)"),
    value: formatMinor(Number(home.giving.totalCents), home.giving.currency, await getLocale(), { maximumFractionDigits: 0 }) });
  const when = (row: OverviewFocus) => row.at === null ? "" : row.allDay ? format.dateTime(new Date(`${row.at}T12:00:00Z`), { month: "short", day: "numeric", timeZone: "UTC" })
    : format.dateTime(new Date(row.at), row.overdue ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: home.timeZone } : { hour: "numeric", minute: "2-digit", timeZone: home.timeZone });
  const focus: FocusRow[] = (home.focus ?? []).map((row) => ({ id: row.id, kind: row.kind, title: row.title, overdue: row.overdue, href: row.href,
    meta: row.overdue ? t("focusOverdue", { when: when(row) }) : row.kind === "event" ? t("focusEvent", { when: when(row) }) : row.allDay ? t("focusToday") : t("focusDue", { when: when(row) }) }));
  const notices = home.notifications && home.notifications.items.length > 0 ? home.notifications : null;
  const communities = home.communities?.length ? home.communities : null;
  const empty = !communities && figures.length === 0 && !notices && focus.length === 0 && recent.length === 0;
  return <div data-ministry-home className="flex flex-col [&>section]:mt-[18px] [&>section:first-of-type]:mt-0.5">
    <h1 className="text-page-title mb-4 font-semibold tracking-tight max-lg:sr-only">{t("pageTitle")}</h1>
    {communities && <section aria-labelledby="home-communities">
      <BlockHeading id="home-communities" title={t("yourCommunities")} href={`${root}/communities`} seeAll={t("seeAll")} />
      <CommunityShortcuts tenantId={tenantId} communities={communities} />
    </section>}
    {figures.length > 0 && <section aria-labelledby="home-figures">
      <BlockHeading id="home-figures" title={t("analytics")} seeAll={t("seeAll")} />
      <HomeFigures figures={figures} />
    </section>}
    {notices && <section aria-labelledby="home-notifications">
      <BlockHeading id="home-notifications" title={t("notifications")} href={`${root}/crm/tasks?assignee=me&status=all`} seeAll={t("seeAll")} />
      <HomeNotifications tenantId={tenantId} initial={notices} />
    </section>}
    {focus.length > 0 && <section aria-labelledby="home-focus">
      <BlockHeading id="home-focus" title={t("todaysFocus")} href={`${root}/crm/tasks?assignee=me`} seeAll={t("seeAll")} />
      <HomeFocus rows={focus} />
    </section>}
    {recent.length > 0 && <section aria-labelledby="home-recent">
      <BlockHeading id="home-recent" title={t("recentlyOpened")} seeAll={t("seeAll")} />
      <HomeRecent rows={recent} />
    </section>}
    {empty && <Empty className="mt-6"><EmptyHeader><EmptyMedia variant="icon"><LayoutDashboard aria-hidden="true" /></EmptyMedia><EmptyTitle>{t("empty")}</EmptyTitle></EmptyHeader></Empty>}
  </div>;
}
