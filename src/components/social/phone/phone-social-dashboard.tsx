/** Harvest-owned layout from the founder's harvest-mobile prototype (publish.js `dashboard('Social')`). It only places kit-derived parts: PhoneStatPair (stat-card12), PhoneViewsChart (chart69) and the shared chat row of PhoneInboxList (chat-ui1). Notes: docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChartNoAxesCombined, MessageSquareText, RotateCw, UserCog } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMoment, useReaderZone } from "@/components/reader-zone";
import { dayKey } from "@/lib/event-view";

import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ChatListRow } from "@/components/chat/chat-list-row";
import { EmptyState } from "@/components/empty-state";
import { useNumberFormat } from "@/components/social/analytics/reading-text";
import { useAnalytics } from "@/components/social/analytics/use-analytics";
import { PhoneEmpty, PhoneSectionHead } from "@/components/social/phone/phone-queue";
import { PhoneStatPair, type PhoneStat } from "@/components/social/phone/phone-stat-pair";
import { PhoneViewsChart } from "@/components/charts/lazy-charts";
import { memberInitials } from "@/lib/community-members";
import { deltaOf, hasNoData, presetRange, todayIn, daysInRange, type Reading, type SeriesMetric } from "@/lib/social/analytics-view";
import { inboxApi, type InboxItem } from "@/lib/social/inbox";
import { joinParts } from "@/lib/social/join";
import { platformLabels } from "@/lib/social/labels";
import { browserTimeZone } from "@/lib/social/time";
import { useHydrated } from "@/hooks/use-hydrated";
import { useIsMobile } from "@/hooks/use-mobile";
import type { DashboardFirst } from "@/server/social/dashboard-first";

type Conversations = { status: "loading" | "ready" | "error"; items: InboxItem[] };

/** The three latest conversations of every channel, from the inbox list route (live provider text, never stored). */
function useLatestConversations(tenantId: string, enabled: boolean, first: InboxItem[] | null): Conversations {
  const [state, setState] = useState<Conversations>(() => first ? { status: "ready", items: first } : { status: "loading", items: [] });
  // The server's read is this visit's read: the provider is not asked twice, and a failure cannot replace a list that is already shown.
  const served = useRef(first ? tenantId : null);
  useEffect(() => {
    if (!enabled || served.current === tenantId) return;
    const controller = new AbortController();
    inboxApi(tenantId).list({ folder: "all" }, undefined, controller.signal)
      .then((page) => setState({ status: "ready", items: page.items.slice(0, 3) }))
      .catch(() => { if (!controller.signal.aborted) setState({ status: "error", items: [] }); });
    return () => controller.abort();
  }, [tenantId, enabled]);
  return state;
}

/**
 * Social > Dashboard on phones (prototype `dashboard('Social')`): the Reach (or Views) and Engagement pair against the previous period, the
 * "People reached" area chart and the latest conversations with See all. The figures come from the read-only Analytics route over the last 28 days
 * (stored snapshots; a missing measure reads Unavailable, never zero). The conversations need the inbox permission and are left out without it.
 */
export function PhoneSocialDashboard({ tenantId, inbox, first }: { tenantId: string; inbox: boolean; first?: DashboardFirst | null }) {
  const hydrated = useHydrated();
  const t = useTranslations("SocialPhone.dashboard"), a = useTranslations("SocialAnalytics"), cards = useTranslations("SocialAnalytics.cards"), it = useTranslations("SocialInbox");
  const format = useNumberFormat(), moment = useMoment(), readerZone = useReaderZone(), router = useRouter();
  const [timezone] = useState(() => browserTimeZone()), [range] = useState(() => presetRange(28, todayIn(timezone)));
  const data = useAnalytics(tenantId, range, timezone, useMemo(() => ({ kind: "all" as const }), []), first);
  const latest = useLatestConversations(tenantId, inbox, first?.conversations ?? null);
  const report = data.report, exposure = report?.summary.exposure.metric ?? "reach";
  const base = `/workspaces/${tenantId}/social`, period = a("range.previous", { days: daysInRange(range.from, range.to) });
  const stat = (key: SeriesMetric, label: string, reading: Reading, previous: Reading | undefined, color: string): PhoneStat =>
    ({ key, label, reading, delta: deltaOf(reading, previous), points: data.series[key] ?? [], color });

  let figures: React.ReactNode;
  if (data.status === "loading") figures = <div className="flex flex-col gap-4" data-testid="dashboard-loading"><div className="grid grid-cols-2 gap-3"><Skeleton className="h-36 rounded-2xl" /><Skeleton className="h-36 rounded-2xl" /></div><Skeleton className="h-64 rounded-2xl" /></div>;
  else if (data.status === "unavailable") figures = <EmptyState icon={ChartNoAxesCombined} title={a("states.unavailableTitle")} description={a("states.unavailable")} solid />;
  else if (data.status === "error" || !report) figures = <Alert variant="destructive" data-testid="dashboard-error"><AlertDescription className="flex flex-wrap items-center gap-3">{a("states.error")}
    <Button type="button" variant="outline" size="responsive" onClick={data.retry}><RotateCw aria-hidden="true" />{a("states.retry")}</Button></AlertDescription></Alert>;
  else if (data.accounts.length === 0 && report.accounts.length === 0) figures = <EmptyState icon={UserCog} illustration="emptyConnect" title={a("states.noAccountsTitle")} description={a("states.noAccounts")} solid
    action={<Button asChild size="responsive"><Link href={`${base}/accounts`} prefetch={false}>{a("states.connect")}</Link></Button>} />;
  else if (hasNoData(report)) figures = <EmptyState illustration="emptyChart" icon={ChartNoAxesCombined} title={a("states.noDataTitle")} description={a("states.noData")} solid className="min-h-[200px]" />;
  else figures = <>
    <PhoneStatPair format={format} periodLabel={period} stats={[
      stat(exposure, cards(exposure), report.summary.exposure.reading, data.previous?.[exposure], "var(--chart-1)"),
      stat("engagement", cards("engagement"), report.summary.engagement, data.previous?.engagement, "var(--chart-2)"),
    ]} />
    <PhoneViewsChart title={exposure === "reach" ? t("reached") : t("perDay", { metric: cards(exposure) })} points={data.series[exposure] ?? []} timezone={report.range.timezone} />
  </>;

  const time = (item: InboxItem) => {
    if (!item.activityAt) return null;
    const date = new Date(item.activityAt), today = dayKey(new Date().toISOString(), readerZone) === dayKey(date.toISOString(), readerZone);
    return moment(date, today ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" });
  };

  return <div className="flex min-w-0 flex-col gap-6" data-testid="phone-social-dashboard" data-ready={data.status !== "loading" && (!inbox || latest.status !== "loading") ? "true" : undefined}>
    <h1 className="sr-only">{t("title")}</h1>
    <section className="flex flex-col gap-4" aria-label={t("figures")}>{figures}</section>
    {inbox && <section className="flex flex-col gap-1" aria-label={t("conversations")} data-testid="dashboard-conversations">
      <PhoneSectionHead title={t("conversations")} action={{ label: t("seeAll"), href: `${base}/inbox`, testId: "dashboard-see-inbox" }} />
      {latest.status === "loading" ? <ul className="divide-y" aria-label={t("conversations")}>{[0, 1].map((row) => <li key={row} className="flex gap-3 py-3"><Skeleton className="size-10 shrink-0 rounded-full" /><div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-4/5" /></div></li>)}</ul>
        : latest.status === "error" ? <Alert variant="destructive" role="alert"><AlertDescription>{it("list.failed")}</AlertDescription></Alert>
        : latest.items.length === 0 ? <PhoneEmpty card testId="dashboard-conversations-empty" icon={MessageSquareText} title={t("noConversationsTitle")} body={t("noConversations")} action={t("openInbox")} href={`${base}/inbox`} />
        : <ul className="bg-card flex flex-col divide-y rounded-2xl border px-4" data-testid="dashboard-conversation-list">
          {latest.items.map((item) => {
            const platform = platformLabels[item.account.platform], kind = it(`kind.${item.kind}`), title = item.title ?? it("row.untitled", { kind }), unread = !item.readInHarvest, at = hydrated ? time(item) : null; // the reader's own clock and time zone
            return <ChatListRow key={item.id} active={null} onSelect={() => router.push(`${base}/inbox?item=${item.id}`)}
              className="-mx-4 px-4 pe-4" buttonClassName="min-h-[4.5rem] items-start gap-3 px-0 py-3" nameClassName={cn("text-sm", unread ? "font-semibold" : "font-medium")}
              buttonProps={{ "data-testid": "dashboard-conversation", "data-unread": unread }}
              avatar={<Avatar className="mt-0.5 size-10" aria-hidden="true"><AvatarFallback>{memberInitials(title)}</AvatarFallback></Avatar>}
              name={<><span className="sr-only">{it("row.label", { platform, kind, unread: unread ? "yes" : "no" })} </span>{title}</>}
              time={at && <time dateTime={item.activityAt ?? undefined} className={cn("shrink-0 text-xs tabular-nums", unread ? "text-foreground" : "text-muted-foreground")}>{at}</time>}
              preview={<span className="flex min-w-0 flex-1 flex-col gap-1">
                {item.preview && <span className="text-muted-foreground line-clamp-1 text-[13px] leading-snug">{item.preview}</span>}
                <span className="text-muted-foreground text-xs" aria-hidden="true">{joinParts([platform, kind])}</span>
              </span>}
              trailing={unread ? <span className="ms-auto flex shrink-0 self-start pt-1.5"><Badge className="size-2.5 min-w-0 rounded-full p-0" aria-hidden="true" /></span> : null} />;
          })}
        </ul>}
    </section>}
  </div>;
}

/**
 * The same screen for a ministry with no social account: nothing to fetch, so the server's first paint already says so. No account also means
 * no conversations.
 */
function PhoneSocialNoAccounts({ tenantId, inbox }: { tenantId: string; inbox: boolean }) {
  const t = useTranslations("SocialPhone.dashboard"), a = useTranslations("SocialAnalytics");
  const base = `/workspaces/${tenantId}/social`;
  return <div className="flex min-w-0 flex-col gap-6" data-testid="phone-social-dashboard" data-ready="true">
    <h1 className="sr-only">{t("title")}</h1>
    <section className="flex flex-col gap-4" aria-label={t("figures")}><EmptyState icon={UserCog} illustration="emptyConnect" title={a("states.noAccountsTitle")} description={a("states.noAccounts")} solid
      action={<Button asChild size="responsive"><Link href={`${base}/accounts`} prefetch={false}>{a("states.connect")}</Link></Button>} /></section>
    {inbox && <section className="flex flex-col gap-1" aria-label={t("conversations")} data-testid="dashboard-conversations">
      <PhoneSectionHead title={t("conversations")} action={{ label: t("seeAll"), href: `${base}/inbox`, testId: "dashboard-see-inbox" }} />
      <PhoneEmpty card testId="dashboard-conversations-empty" icon={MessageSquareText} title={t("noConversationsTitle")} body={t("noConversations")} action={t("openInbox")} href={`${base}/inbox`} />
    </section>}
  </div>;
}

/** The /social/dashboard route: the phone dashboard below 1024px; desktop has no dashboard page, so a desktop visit shows the Analytics screen (as /social/publish shows the queue). */
export function SocialDashboardScreen({ tenantId, inbox, noAccounts, first, desktop }: { tenantId: string; inbox: boolean; noAccounts: boolean; first: DashboardFirst | null; desktop: React.ReactNode }) {
  const mobile = useIsMobile(), hydrated = useHydrated();
  if (!noAccounts && !first) return mobile ? <PhoneSocialDashboard tenantId={tenantId} inbox={inbox} /> : <>{desktop}</>;
  // The server cannot know the width, so it sends both and CSS shows one; the keys keep the shown one mounted through hydration.
  return <>
    {(!hydrated || mobile) && <div key="phone" className="lg:hidden">{noAccounts ? <PhoneSocialNoAccounts tenantId={tenantId} inbox={inbox} /> : <PhoneSocialDashboard tenantId={tenantId} inbox={inbox} first={first} />}</div>}
    {(!hydrated || !mobile) && <div key="desktop" className={hydrated ? "contents" : "hidden lg:contents"}>{desktop}</div>}
  </>;
}
