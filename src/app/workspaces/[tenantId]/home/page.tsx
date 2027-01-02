import { churchListingHref } from "@/lib/church-listing-href";
import type { ReactNode } from "react";
import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { CalendarDays, HandCoins, LayoutDashboard, ListChecks, UsersRound } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { formatClock } from "@/lib/clock";
import { clockLocale } from "@/server/clock-locale";
import { ministryHomeOverview, type OverviewFocus, type OverviewTrend } from "@/server/home-overview";
import { homeNotices } from "@/lib/home-notices";
import { AccessError } from "@/server/permissions";
import { homePageParts, workspaceHome, type WorkspaceHome } from "@/server/dashboard-data";
import { getHomeLayout } from "@/server/home-layout";
import { enabledNavFeatures, shellNavFeatures } from "@/server/nav-features";
import { ministryNavFeatures } from "@/lib/ministry-features";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { getWorkspace } from "@/server/workspaces";
import { resolvePhoneNavigation } from "@/lib/navigation";
import { resolveUnifiedPhoneNavigation } from "@/lib/unified-navigation";
import { resolveCompactPhone } from "@/lib/compact-phone-navigation";
import { appsFromGroups, defaultFavorites, ministryAppIds } from "@/lib/phone-apps";
import { ministryHomeBody } from "@/server/home-body";
import { MinistryHomeBody, type HomeApp, type QuickCard } from "@/components/home/ministry-home-body";
import { taskPercent } from "@/lib/campaigns";
import { arrangeHomeBlocks, defaultBlockOrder, defaultHomeLayout, homeBlockIds, resolveQuickActions, type HomeBlockId, type QuickActionId, homeGroupOrder } from "@/lib/home-layout";
import { QuickActionTiles } from "@/components/home/quick-action-tiles";
import { dayKey } from "@/lib/event-view";
import { uuidInput } from "@/lib/contact-input";
import { formatMinor } from "@/lib/money";
import { AccessState } from "@/components/access-state";
import { BlockHeading } from "@/components/home/block-heading";
import { CommunityShortcuts } from "@/components/home/community-shortcuts";
import { HomeFigures, type HomeFigure } from "@/components/home/home-figures";
import { HomeEmptyCard, HomeFocus, type FocusRow } from "@/components/home/home-focus";
import { HomeNotifications } from "@/components/home/home-notifications";
import { HomeRecent, type RecentRow } from "@/components/home/home-recent";
import { listRecentItems } from "@/server/recent-items";
import { firstSteps } from "@/server/first-steps";
import { FirstStepsCard } from "@/components/home/first-steps-card";
import { goalIds } from "@/lib/first-run";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { TrendPoint } from "@/components/crm/reports/report-trend-card";
import { listHomePins } from "@/server/home-pins";
import { CustomizeHomeButton } from "@/components/home/customize-home-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { HomeDashboard, type HomeBlock } from "@/components/home/home-dashboard";
import { HomeGivingCard, type HomeGiving } from "@/components/home/home-giving-card";
import { HomeKpiStrip, type HomeKpi } from "@/components/home/home-kpi-strip";
import { HomeListCard, type HomeListRow } from "@/components/home/home-list-card";
import { HomeTrendCard } from "@/components/home/home-trend-card";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("MinistryHome");
  return { title: t("pageTitle") };
}

/**
 * Ministry Home > Overview (Harvest Mobile M3), the Home tab's first section on phones. Layout and order from the founder's prototype
 * (`src/harvest/core.js` `home()` in bumbmatei-sys/harvest-mobile): your communities, the ministry's figures with their weekly trend lines,
 * notifications, today's focus and recently opened.
 * Every block reads through `ministryHomeOverview`, which checks each module's own read permission; a block the member may not see is left out,
 * and one with nothing in it shows its heading over a short empty line (founder rule, 4 Dec 2026: never hide a section for being empty). From 1024px the page is the desktop Home dashboard (`HomeDashboard`): the KPI row, people and giving charts, the
 * member's open tasks, the next events and community activity, each also behind its module's own permission (`workspaceHome`).
 */
/** A line needs two neighbouring weeks with a figure, one of them above zero: anything less leaves the chart an empty grid (small counts are withheld). */
const drawsNothing = (points: readonly TrendPoint[], keys: readonly string[]) => !keys.some((key) => points.some((point, index) => {
  const value = point.values[key], next = points[index + 1]?.values[key];
  return value !== null && next !== null && next !== undefined && value + next > 0;
}));

const pinPaths = { person: "crm/people", project: "campaigns", form: "crm/forms" } as const;

export default async function MinistryHomePage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ setup?: string }> }) {
  const t = await getTranslations("MinistryHome");
  const format = await getFormatter();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const gettingStarted = await firstSteps(getDb(), session.user.id, tenantId, enabledNavFeatures()).catch(() => null);
  const words = await getTranslations("FirstSteps"), goalWords = await getTranslations("Onboarding");
  const firstCard = gettingStarted ? <FirstStepsCard seed={tenantId} variant="sea" title={gettingStarted.list === "next" ? words("nextTitle") : undefined} saveUrl={`/api/workspaces/${tenantId}/first-steps`} doneTitle={words(gettingStarted.list === "next" ? "title" : "ministry")}
    goals={{ title: words("changeGoal"), current: gettingStarted.goal, options: goalIds.map((id) => ({ id, label: goalWords(`goal.goals.${id}`) })) }}
    steps={gettingStarted.steps.map((step) => ({ ...step, title: words(`steps.${step.id}.title`), hint: words(`steps.${step.id}.hint`) }))} /> : null;
  const [home, recentItems, dash, workspace, savedLayout, body, pins] = await Promise.all([ministryHomeOverview(getDb(), session.user.id, tenantId).catch(denied),
    listRecentItems(getDb(), session.user.id, tenantId).catch(denied), workspaceHome(getDb(), session.user.id, tenantId, new Date(), homePageParts).catch(denied),
    getWorkspace(getDb(), session.user.id, tenantId).catch(denied), getHomeLayout(getDb(), session.user.id, tenantId).catch(denied),
    unifiedNavEnabled() ? ministryHomeBody(getDb(), session.user.id, tenantId).catch(denied) : null,
    unifiedNavEnabled() ? listHomePins(getDb(), session.user.id, tenantId).catch(denied) : null]);
  if (!home || !workspace) return <AccessState />;
  const layout = savedLayout ?? defaultHomeLayout;
  const recent: RecentRow[] = (recentItems ?? []).map((item) => ({ key: `${item.kind}-${item.id}`, kind: item.kind, title: item.title.trim() || t("untitled"), meta: t(`recentKind.${item.kind}`), href: item.href }));
  const root = `/workspaces/${tenantId}`, unified = unifiedNavEnabled();
  const figures: HomeFigure[] = [];
  const line = (trend: OverviewTrend | undefined, color: string) => trend && { color, points: trend.map((point) => ({ key: point.week, value: point.value })) };
  // Founder rule (4 Dec 2026): a section the member may read always shows, empty or not; with no data its card says so ("No gifts yet").
  if (home.contacts !== undefined) figures.push({ id: "contacts", label: t("contacts"), value: format.number(home.contacts, "integer"), note: t("contactsNote"), icon: UsersRound,
    trend: line(home.contactsTrend, "var(--accent-sage)"), empty: home.contacts === 0 ? t("noContacts") : undefined });
  // Given in other currencies, on a quiet line of their own ("and €120"): currencies are never added up.
  const otherGiving = home.giving?.others?.length ? (await getTranslations("MinistryHome.dashboard"))("alsoGiven", { amounts: format.list(await Promise.all(home.giving.others.map(async (other) =>
    formatMinor(Number(other.totalCents), other.currency, await getLocale(), { maximumFractionDigits: 0 })))) }) : undefined;
  if (home.giving) figures.push({ id: "giving", also: otherGiving, label: t("giving"), icon: HandCoins, note: t("givingNote", { count: home.giving.gifts }), trend: line(home.giving.trend, "var(--accent-blue)"),
    value: formatMinor(Number(home.giving.totalCents), home.giving.currency, await getLocale(), { maximumFractionDigits: 0 }) });
  else if (home.giving === null) figures.push({ id: "giving", label: t("giving"), icon: HandCoins, value: "", note: "", empty: t("noGifts") });
  const clocks = await clockLocale(session.user.id), clock = (at: Date, timeZone: string) => formatClock(at, clocks, timeZone);
  const when = (row: OverviewFocus) => row.at === null ? "" : row.allDay ? format.dateTime(new Date(`${row.at}T12:00:00Z`), { month: "short", day: "numeric", timeZone: "UTC" })
    : row.overdue ? `${format.dateTime(new Date(row.at), { month: "short", day: "numeric", timeZone: home.timeZone })}, ${clock(new Date(row.at), home.timeZone)}` : clock(new Date(row.at), home.timeZone);
  const focus: FocusRow[] = (home.focus ?? []).map((row) => ({ context: row.context, at: row.at, allDay: row.allDay, id: row.id, kind: row.kind, title: row.title, overdue: row.overdue, href: row.href,
    time: row.kind === "event" && row.at ? when(row) : undefined, meta: row.overdue ? t("focusOverdue", { when: when(row) }) : row.kind === "event" ? t("focusEvent", { when: when(row) }) : row.allDay ? t("focusToday") : t("focusDue", { when: when(row) }) }));
  // Nothing twice (founder): a task already listed in My work, open on this Home, is not repeated under Needs attention.
  const inMyWork = new Set(unified && body && !layout.hiddenGroups.includes("myWork") && !layout.collapsedGroups.includes("myWork")
    ? (home.focus ?? []).filter((row) => row.kind !== "event").map((row) => row.id) : []);
  const shownNotices = home.notifications && homeNotices(home.notifications.items, home.notifications.unread, inMyWork);
  const notices = shownNotices && shownNotices.items.length > 0 ? shownNotices : null;
  const communities = home.communities?.length ? home.communities : null;
  // Only a member who may read none of the sections gets the page-wide empty state; otherwise each section shows, empty or not.
  const empty = home.communities === undefined && figures.length === 0 && !home.notifications && home.focus === undefined && recent.length === 0;

  // Desktop dashboard (Studio Admin audit, kit items dashboards-block9, kpi-card1, chart9, chart26): the same figures as the phone, plus the member's
  // open tasks, the next events and community activity from `workspaceHome`, which checks each module's own permission and switch.
  const d = await getTranslations("MinistryHome.dashboard");
  const today = dayKey(new Date().toISOString(), home.timeZone), nowIso = new Date().toISOString();
  const kpis: HomeKpi[] = [];
  const weekly = (trend: OverviewTrend | undefined) => (trend ?? []).reduce((sum, point) => sum + (point.value ?? 0), 0);
  if (home.contacts !== undefined) kpis.push({ id: "contacts", label: t("contacts"), icon: UsersRound, value: format.number(home.contacts, "integer"),
    note: d("addedWeeks", { count: weekly(home.contactsTrend) }) });
  if (home.giving) kpis.push({ id: "giving", also: otherGiving, label: t("giving"), icon: HandCoins, note: t("givingNote", { count: home.giving.gifts }),
    value: format.number(Number(home.giving.totalCents) / 100, { style: "currency", currency: home.giving.currency, maximumFractionDigits: 0 }) });
  const taskOverdue = (task: NonNullable<WorkspaceHome["tasks"]>[number]) => task.due !== null && (task.source === "crm" ? task.due < nowIso : task.due < today);
  const taskDay = (task: NonNullable<WorkspaceHome["tasks"]>[number]) => task.due === null ? null : task.source === "crm" ? dayKey(task.due, home.timeZone) : task.due;
  if (dash?.tasks) kpis.push({ id: "tasks", label: d("openTasks"), icon: ListChecks, value: format.number(dash.tasks.length),
    note: d("overdue", { count: dash.tasks.filter(taskOverdue).length }) });
  if (dash?.upcomingEvents) kpis.push({ id: "events", label: d("upcomingEvents"), icon: CalendarDays,
    // The server lists at most five upcoming events.
    value: dash.upcomingEvents.length >= 5 ? d("fivePlus") : format.number(dash.upcomingEvents.length),
    note: dash.upcomingEvents[0] ? d("next", { when: format.dateTime(new Date(dash.upcomingEvents[0].startsAt), { month: "short", day: "numeric", timeZone: dash.upcomingEvents[0].timeZone }) }) : undefined });
  // The unified phone shows the pair of Open tasks and Upcoming events beside Contacts and Giving (a 2 x 2 grid), from the same reads as the desktop KPIs.
  if (unified) for (const kpi of kpis.filter((item) => item.id === "tasks" || item.id === "events")) figures.push({ id: kpi.id, label: kpi.label, icon: kpi.icon, value: kpi.value, note: kpi.note ?? "" });
  const taskRows: HomeListRow[] = [...dash?.tasks ?? []].sort((a, b) => (taskDay(a) ?? "9999").localeCompare(taskDay(b) ?? "9999")).slice(0, 5).map((task) => {
    const day = taskDay(task), overdue = taskOverdue(task);
    return { id: `${task.source}-${task.id}`, title: task.title, badge: d(`taskKinds.${task.source}`), tone: overdue ? "overdue" : day === today ? "today" : "later",
      when: day === null ? d("noDueDate") : overdue ? d("overdueOn", { when: format.dateTime(new Date(`${day}T12:00:00Z`), { month: "short", day: "numeric", timeZone: "UTC" }) })
        : day === today ? d("dueToday") : d("dueOn", { when: format.dateTime(new Date(`${day}T12:00:00Z`), { month: "short", day: "numeric", timeZone: "UTC" }) }),
      href: task.source === "campaign" && task.campaignId ? `${root}/campaigns/${task.campaignId}` : `${root}/crm/tasks?assignee=me` };
  });
  const eventRows: HomeListRow[] = (dash?.upcomingEvents ?? []).map((event) => ({ id: event.id, title: event.title, badge: d("event"),
    tone: dayKey(event.startsAt, event.timeZone) === dayKey(nowIso, event.timeZone) ? "today" : "later",
    when: `${format.dateTime(new Date(event.startsAt), { weekday: "short", month: "short", day: "numeric", timeZone: event.timeZone })}, ${clock(new Date(event.startsAt), event.timeZone)}`,
    href: `${root}/events/${event.id}`, date: { month: format.dateTime(new Date(event.startsAt), { month: "short", timeZone: event.timeZone }), day: format.dateTime(new Date(event.startsAt), { day: "numeric", timeZone: event.timeZone }) } }));
  const people: TrendPoint[] = (home.contactsTrend ?? []).map((point) => ({ day: point.week, values: { people: point.value }, noData: point.value === null }));
  const activity: TrendPoint[] = (dash?.community?.posts ?? []).map((point, index) => ({ day: point.date,
    values: { posts: point.value, members: dash?.community?.newMembers[index]?.value ?? null } }));
  const month = (date: string) => dash?.giving?.find((entry) => entry.currency === home.giving?.currency)?.raised.find((row) => row.date === date)?.value ?? null;
  const months = dash?.giving?.[0]?.raised.map((row) => row.date) ?? [];
  const giving: HomeGiving | null = home.giving ? { currency: home.giving.currency, totalCents: home.giving.totalCents, gifts: home.giving.gifts, also: otherGiving,
    lastMonthCents: months[0] ? month(months[0]) : null, thisMonthCents: months[1] ? month(months[1]) : null,
    weeks: home.giving.trend.map((point) => ({ week: point.week, cents: point.value })) } : null;
  const desktop = kpis.length > 0 || dash?.tasks !== undefined || dash?.upcomingEvents !== undefined || dash?.community !== undefined;

  // The unified phone Home body (UI rework R2): a row of counts over collapsible Favorites, My work, Active projects, Recent and Pinned groups, with real counts.
  // It replaces the earlier phone sections (and their trend charts, which live in Finance and Reports); the desktop dashboard keeps its own blocks.
  const shell = await getTranslations("ComponentsAppShell");
  let homeBody: ReactNode = null;
  if (unified && body) {
    const b = await getTranslations("MinistryHome.body");
    // The same apps, ids, labels and routes as the phone grid: the compact navigation model over what this member can open (R1's phone-apps).
    const model = resolveCompactPhone({ mode: "ministry", nav: resolveUnifiedPhoneNavigation({ tenantId, role: workspace.role, audience: workspace.audience, pathname: `${root}/home`, features: [...await shellNavFeatures(), ...ministryNavFeatures(workspace)] }) });
    const apps: HomeApp[] = appsFromGroups([...model.fixed, ...model.tools], ministryAppIds).filter((app) => app.pinnable && app.href).map((app) => ({ id: app.id, label: shell(`phoneApps.${app.label}`), href: app.href! }));
    const favorites = (layout.favorites ?? defaultFavorites(workspace.audience)).filter((id) => apps.some((app) => app.id === id));
    const todays = (dash?.tasks ?? []).filter((task) => taskOverdue(task) || taskDay(task) === today);
    const overdueCount = todays.filter(taskOverdue).length;
    const quickCards: QuickCard[] = [];
    if (dash?.tasks) quickCards.push({ id: "tasks", count: todays.length, sub: overdueCount > 0 ? b("overdueCount", { count: overdueCount }) : b("dueToday"), alert: overdueCount > 0, href: `${root}/crm/tasks?assignee=me` });
    if (body.followUps !== null) quickCards.push({ id: "followUps", count: body.followUps, sub: b("toDo"), href: `${root}/connect/follow-up` });
    if (body.messages !== null) quickCards.push({ id: "messages", count: body.messages.count, sub: b("unreadLabel"), href: body.messages.source === "social" ? `${root}/social/inbox` : `${root}/communities` });
    if (body.upcomingEvents !== null) quickCards.push({ id: "events", count: body.upcomingEvents, sub: b("eventsLabel"), href: `${root}/events` });
    // A project's task is one of the same tasks (U02): it is in My work too.
    const work = home.focus === undefined ? null : focus.filter((row) => row.kind !== "event").map((row) => ({ id: row.id, title: row.title, subtitle: row.context ?? "",
      // The reference's end column: the time of day, or "Overdue" in red.
      end: row.overdue ? b("workOverdue") : row.at && !row.allDay ? clock(new Date(row.at), home.timeZone) : b("workToday"),
      overdue: row.overdue, href: row.href }));
    const projects = body.projects?.map((project) => ({ id: project.id, name: project.name, percent: taskPercent(project.done, project.total), href: `${root}/campaigns/${project.id}`,
      subtitle: project.tasks === 0 ? b("noProjectTasks") : b("projectTaskCount", { count: project.tasks }) })) ?? null;
    homeBody = <MinistryHomeBody first={firstCard} attention={home.listing && { title: t(home.listing.hidden ? "listing.hidden" : "listing.due"), subtitle: t("listing.type"), href: churchListingHref(root) }} tenantId={tenantId} quick={quickCards} apps={apps} favorites={favorites} collapsed={layout.collapsedGroups} order={homeGroupOrder(layout.groupOrder)} hidden={layout.hiddenGroups}
      defaults={defaultFavorites(workspace.audience).filter((id) => apps.some((app) => app.id === id))} work={work}
      projects={projects} recent={home.focus === undefined && recent.length === 0 ? null : recent.map((row) => ({ id: row.key, title: row.title, subtitle: row.meta, href: row.href }))}
      // One Pinned list: pinned records (read live with this member's rights), then documents pinned through their favourite.
      pinned={body.pinned === null && !pins?.length ? null : [
        ...(pins ?? []).map((pin) => ({ id: pin.id, title: pin.title.trim() || t("untitled"), subtitle: b(`pinKinds.${pin.kind}`), href: `${root}/${pinPaths[pin.kind]}/${pin.id}` })),
        ...(body.pinned ?? []).map((doc) => ({ id: doc.id, title: doc.title.trim() || t("untitled"), subtitle: b("document"), href: `${root}/docs/${doc.id}` }))]} />;
  }

  // Desktop blocks beside one another once the new body is there (see the KPI row below).
  const paired = homeBody !== null, attention = Boolean(home.notifications && (notices || home.listing));
  // Needs attention has its heading outside its card on phones; beside a chart it stands in one card with the title inside, level with the others.
  // The count sits by the title and "See all" at the end, in the words and size the other cards use; rows keep the card's 24px sides.
  const headedCard = "lg:overflow-hidden lg:rounded-xl lg:border lg:bg-card lg:shadow-soft lg:[&>[data-slot=card]]:rounded-none lg:[&>[data-slot=card]]:border-0 lg:[&>[data-slot=card]]:bg-transparent lg:[&>[data-slot=card]]:shadow-none lg:[&>div:first-child]:mb-2 lg:[&>div:first-child]:justify-start lg:[&>div:first-child]:px-6 lg:[&>div:first-child]:pt-5 lg:[&_h2]:text-base lg:[&_h2]:font-semibold lg:[&_h2]:text-foreground lg:[&_[data-home-badge]]:order-1 lg:[&>div:first-child>a]:order-2 lg:[&>div:first-child>a]:ms-auto lg:[&>div:first-child>a]:me-0 lg:[&_[data-notification-rows]>li>*]:px-6 lg:[&>[data-slot=card]>div:last-child]:px-2";
  // With the new body the charts stand in the left column and the lists in the right (from 1280; one column below that).
  const column = (side: "main" | "side") => paired ? side : undefined;
  const blocks: HomeBlock[] = [];
  // An empty section shows on phones only; the desktop dashboard keeps its own blocks and empty states.
  if (home.communities !== undefined) blocks.push({ id: "communities", on: communities ? "both" : "phone", className: paired ? `${headedCard} lg:[&>:last-child]:px-6 lg:[&>:last-child]:pb-5` : undefined, labelledBy: "home-communities", node: <>
    <BlockHeading id="home-communities" title={t("yourCommunities")} href={`${root}/communities`} seeAll={t("seeAll")} />
    {communities ? <CommunityShortcuts tenantId={tenantId} communities={communities} /> : <HomeEmptyCard id="communities" text={t("noCommunities")} />}
  </> });
  // Quick-action tiles (M19; Eden 31's row under the communities): the person's own choice from their + menu, or the defaults.
  const creatable = resolvePhoneNavigation({ tenantId, role: workspace.role, audience: workspace.audience, pathname: `${root}/home`, features: [...await shellNavFeatures(), ...ministryNavFeatures(workspace)] })
    .create.flatMap((group) => group.items).map((item) => ({ ...item, id: item.id as QuickActionId, label: shell(item.label) }));
  const quick = resolveQuickActions(creatable.map((item) => item.id), layout).flatMap((id) => creatable.filter((item) => item.id === id));
  if (quick.length > 0) blocks.push({ id: "quick", on: "phone", labelledBy: "home-quick", node: <>
    <h2 id="home-quick" className="sr-only">{t("edit.quick")}</h2>
    <QuickActionTiles labelledBy="home-quick" tiles={quick} testId="home-quick" shape={unified ? "card" : "tile"} />
  </> });
  if (figures.length > 0) blocks.push({ id: "figures", on: "phone", labelledBy: "home-figures", node: <>
    <BlockHeading id="home-figures" title={t("analytics")} seeAll={t("seeAll")} />
    <HomeFigures figures={figures} />
  </> });
  if (home.notifications) blocks.push({ id: "notifications", on: attention ? "both" : "phone", span: paired ? 3 : 1, order: paired ? "lg:order-6" : undefined, className: paired ? headedCard : undefined, column: attention ? column("side") : undefined, labelledBy: "home-notifications", node: <>
    <BlockHeading id="home-notifications" title={unified ? t("notifications") : t("notificationsEarlier")} href={`${root}/crm/tasks?assignee=me&status=all`} hideLinkOnPhone={unified} seeAll={t("seeAll")} badge={unified ? notices?.unread : undefined} />
    {notices || home.listing ? <HomeNotifications key={(notices?.items ?? []).map((item) => `${item.id}${item.unread}`).join()} tenantId={tenantId} initial={notices ?? { items: [], unread: 0 }} listing={home.listing} sheets={unified} /> : <HomeEmptyCard id="notifications" text={t("noNotifications")} />}
  </> });
  // Today's schedule is the day's events; My tasks is the rest of today's focus (the founder's Home Today order, 18 Dec 2026).
  // The earlier Home keeps its single focus list (events and tasks together, no schedule block, no greeting).
  const scheduleRows = unified ? focus.filter((row) => row.kind === "event") : [], taskFocus = unified ? focus.filter((row) => row.kind !== "event") : focus;
  // Not an editable block (the database lists six): it sits just above My tasks, or under the greeting when My tasks is hidden.
  const scheduleBlock: HomeBlock | null = home.focus === undefined || !unified ? null : { id: "schedule", on: "phone", labelledBy: "home-schedule", node: <>
    <BlockHeading id="home-schedule" title={t("todaysSchedule")} href={`${root}/calendar`} seeAll={unified ? t("calendarLink") : t("seeAll")} plain={unified} />
    {scheduleRows.length > 0 ? <HomeFocus rows={scheduleRows} sheet={unified ? { tenantId, open: t("open"), complete: t("markComplete"), event: d("event"), today: t("focusToday") } : undefined} /> : <HomeEmptyCard id="schedule" text={t("noScheduleToday")} />}
  </> };
  if (home.focus !== undefined) blocks.push({ id: "focus", on: "phone", labelledBy: "home-focus", node: <>
    <BlockHeading id="home-focus" title={unified ? t("todaysFocus") : t("todaysFocusEarlier")} href={unified ? `${root}/crm/tasks?create=task` : `${root}/crm/tasks?assignee=me`} seeAll={unified ? t("addTask") : t("seeAll")} plain={unified} />
    {taskFocus.length > 0 ? <HomeFocus rows={taskFocus} sheet={unified ? { tenantId, open: t("open"), complete: t("markComplete"), event: d("event"), today: t("focusToday") } : undefined} /> : <HomeEmptyCard id="focus" text={t("nothingToday")} />}
  </> });
  if (recent.length > 0) blocks.push({ id: "recent", on: "both", span: notices ? 2 : 3, labelledBy: "home-recent", node: <>
    <BlockHeading id="home-recent" title={t("recentlyOpened")} seeAll={t("seeAll")} />
    <HomeRecent rows={recent} />
  </> });
  if (empty) blocks.push({ id: "empty", on: desktop ? "phone" : "both", node: <Empty className="mt-6 lg:mt-0"><EmptyHeader><EmptyMedia variant="icon"><LayoutDashboard aria-hidden="true" /></EmptyMedia><EmptyTitle>{t("empty")}</EmptyTitle></EmptyHeader></Empty> });
  // With the new body the counts and My work already show open tasks and events (founder, 23 Dec 2026: no repeats): no KPI strip and no task card.
  // Contacts is then a figure inside the People chart (Giving already leads its own). Beside each chart sits one card; a chart with no partner goes across.
  if (kpis.length > 0 && !paired) blocks.push({ id: "kpis", on: "desktop", label: t("analytics"), node: <HomeKpiStrip metrics={kpis} label={t("analytics")} /> });
  if (home.contacts !== undefined) blocks.push({ id: "people", on: "desktop", span: paired ? 3 : 2, column: column("main"), label: d("peopleTitle"), node: <HomeTrendCard id="home-people" title={d("peopleTitle")}
    caption={d("peopleCaption")} points={people} empty={home.contacts === 0 ? d("noPeople") : undefined}
    figures={paired ? [{ label: d("peopleStat"), value: format.number(home.contacts, "integer") }, { label: d("newStat"), value: `+${format.number(weekly(home.contactsTrend))}` }] : undefined}
    series={[{ key: "people", label: d("peopleAdded"), color: "var(--accent-sage)" }]} /> });
  if (dash?.tasks && !paired) blocks.push({ id: "tasks", on: "desktop", span: 1, labelledBy: "home-tasks", node: <HomeListCard id="tasks" title={d("yourTasks")} rows={taskRows}
    empty={d("noTasks")} emptyIcon={ListChecks} seeAll={{ href: `${root}/crm/tasks?assignee=me`, label: t("seeAll") }} /> });
  if (home.giving !== undefined) blocks.push({ id: "giving", on: "desktop", span: paired ? 3 : 2, column: column("main"), label: t("giving"), node: <HomeGivingCard giving={giving} title={t("giving")} /> });
  if (dash?.upcomingEvents) blocks.push({ id: "events", on: "desktop", span: paired ? 3 : 1, order: paired ? "lg:order-4" : undefined, column: column("side"), labelledBy: "home-events", node: <HomeListCard id="events" title={d("upcomingEvents")} rows={eventRows}
    empty={d("noEvents")} emptyIcon={CalendarDays} seeAll={{ href: `${root}/events`, label: t("seeAll") }} /> });
  // With nothing to draw the card is left out (the earlier Home keeps its line).
  if (dash?.community && !(paired && drawsNothing(activity, ["posts", "members"]))) blocks.push({ id: "community", on: "desktop", span: paired ? 3 : 2, column: column("side"), label: d("communityTitle"), node: <HomeTrendCard id="home-community" title={d("communityTitle")}
    caption={d("communityCaption")} points={activity} empty={drawsNothing(activity, ["posts", "members"]) ? d("noCommunityActivity") : undefined}
    series={[{ key: "posts", label: d("posts"), color: "var(--primary)" }, { key: "members", label: d("newMembers"), color: "var(--chart-2)" }]} /> });
  // Edit Home (M19): the person's order and hidden blocks apply on phones only; a hidden block that desktop also shows stays on desktop.
  const editable = (block: HomeBlock): block is HomeBlock & { id: HomeBlockId } => block.on !== "desktop" && (homeBlockIds as readonly string[]).includes(block.id);
  const arranged = arrangeHomeBlocks(blocks, layout, unified ? defaultBlockOrder : homeBlockIds);
  let placed = arranged.flatMap((block): HomeBlock[] => !editable(block) || !layout.hidden.includes(block.id) ? [block] : block.on === "both" ? [{ ...block, on: "desktop" }] : []);
  // The greeting and date open the phone Home (not editable, always first).
  const hour = Number(format.dateTime(new Date(), { hour: "numeric", hourCycle: "h23", timeZone: home.timeZone }));
  const first = (session.user.name ?? "").trim().split(/\s+/)[0] || t("greetingFallback");
  if (scheduleBlock) { const at = placed.findIndex((block) => block.id === "focus"); placed.splice(at === -1 ? 0 : at, 0, scheduleBlock); }
  // The new body stands in for every earlier phone section; what desktop shows from those sections stays.
  if (homeBody) placed = placed.flatMap((block): HomeBlock[] => block.on === "phone" ? [] : block.on === "both" ? [{ ...block, on: "desktop" }] : [block]);
  if (unified && !homeBody) placed.unshift({ id: "greeting", on: "phone", label: t("greetingLabel"), node: <div data-home-greeting className="flex items-center justify-between gap-2">
    <div className="min-w-0">
      <p className="text-2xl font-semibold [[data-unified-phone]_&]:max-lg:text-[23px] [[data-unified-phone]_&]:max-lg:font-bold [[data-unified-phone]_&]:max-lg:tracking-[-0.85px] [[data-unified-phone]_&]:max-lg:leading-[1.3]">{t(hour < 12 ? "greetingMorning" : hour < 18 ? "greetingAfternoon" : "greetingEvening", { name: first })}</p>
      <p className="text-muted-foreground text-sm [[data-unified-phone]_&]:max-lg:mt-[3px] [[data-unified-phone]_&]:max-lg:text-xs">{format.dateTime(new Date(), { weekday: "long", month: "long", day: "numeric", ...(unified ? { year: "numeric" } : {}), timeZone: home.timeZone })}</p>
    </div>
  </div> });
  // Desktop shows the same body above its charts; Recent is in it, so its desktop block steps aside.
  if (homeBody) placed = [{ id: "home-body", on: "both", label: t("pageTitle"), node: homeBody }, ...placed.filter((block) => block.id !== "recent")];
  if (!homeBody && firstCard) placed.unshift({ id: "first-steps", on: "both", label: t("pageTitle"), node: firstCard });
  // The first run could not save the address or the logo: one line says so.
  if ((await searchParams).setup === "missed") placed = [{ id: "setup-missed", on: "both", label: t("pageTitle"), node: <Alert data-setup-missed=""><AlertDescription>{t("setupMissed")}</AlertDescription></Alert> }, ...placed];
  return <HomeDashboard title={t("pageTitle")} action={homeBody ? <CustomizeHomeButton label={(await getTranslations("MinistryHome.body"))("customizeHome")} /> : undefined} blocks={placed} />;
}
