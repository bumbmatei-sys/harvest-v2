/** Harvest-owned layout from the founder's harvest-mobile prototype (publish.js `dashboard('Newsletter')`). It only places kit-derived parts: PhoneStatPair (stat-card12), PhoneViewsChart (chart69) and PhoneItemList (list-block13). Notes: docs/ui-sources.md. */
"use client";

import { useSyncExternalStore } from "react";
import { Mail } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { PhoneItemList } from "@/components/phone-nav/phone-item-list";
import { PhoneEmpty, PhoneSectionHead } from "@/components/social/phone/phone-queue";
import { PhoneStatPair } from "@/components/social/phone/phone-stat-pair";
import { PhoneViewsChart } from "@/components/charts/lazy-charts";
import { StatusBadge } from "@/components/status-badge";
import { useIsMobile } from "@/hooks/use-mobile";
import type { AnalyticsOverview } from "@/lib/newsletter-analytics";
import type { SeriesPoint } from "@/lib/social/analytics-view";
import type { StatusTone } from "@/lib/status-tone";

export type RecentSend = { id: string; name: string; state: string; sent: number | null; clicks: number | null };
const tones: Record<string, StatusTone> = { sending: "pending", sent: "success", partial: "warning", failed: "danger", cancelled: "neutral" };
const point = (day: string, value: number | null | undefined): SeriesPoint => ({ day, value: value ?? null, availability: value === null || value === undefined ? "unavailable" : "available" });

/**
 * Newsletter > Dashboard on phones (prototype `dashboard('Newsletter')`): the Subscribers and Link clicks pair for the last 30 days, the
 * Audience growth chart from the daily snapshots and the recent sends (See all opens Campaigns). Harvest records no opens, so the prototype's
 * open rate is link clicks here. A withheld small cohort reads Unavailable, never zero.
 */
export function PhoneNewsletterDashboard({ tenantId, overview, recent }: { tenantId: string; overview: AnalyticsOverview; recent: readonly RecentSend[] }) {
  const t = useTranslations("NewsletterPhone.dashboard"), campaigns = useTranslations("NewsletterCampaigns"), format = useFormatter();
  const count = (value: number) => format.number(value);
  const growth = overview.growth.days.map((day) => point(day.day, day.counts?.subscribed));
  const clicks = overview.clicks.days.map((day) => point(day.day, day.clicks));
  const net = overview.growth.net?.subscribed ?? null;
  const base = `/workspaces/${tenantId}/newsletter`;
  return <div className="flex min-w-0 flex-col gap-6" data-testid="phone-newsletter-dashboard">
    <h1 className="sr-only">{t("title")}</h1>
    <section className="flex flex-col gap-4" aria-label={t("figures")}>
      <PhoneStatPair format={count} periodLabel={t("period")} stats={[
        { key: "subscribers", label: t("subscribers"), reading: point("", overview.audience.subscribed), delta: null, points: growth, color: "var(--chart-1)",
          note: net === null ? t("noChange") : t("net", { count: net, signed: net > 0 ? `+${count(net)}` : count(net) }) },
        { key: "clicks", label: t("clicks"), reading: point("", overview.clicks.total), delta: null, points: clicks, color: "var(--chart-2)", note: t("lastDays", { days: overview.period }) },
      ]} />
      <PhoneViewsChart title={t("growth")} points={growth} timezone="UTC" unavailableLabel={t("noGrowth")} />
    </section>
    <section className="flex flex-col gap-1" aria-label={t("recent")} data-testid="newsletter-recent">
      <PhoneSectionHead title={t("recent")} action={{ label: t("seeAll"), href: `${base}/campaigns`, testId: "newsletter-see-campaigns" }} />
      {recent.length === 0 ? <PhoneEmpty card testId="newsletter-recent-empty" icon={Mail} title={t("noneTitle")} body={t("none")} action={t("write")} href={`${base}/campaigns`} />
        : <PhoneItemList label={t("recent")} items={recent.slice(0, 3).map((item) => ({ id: item.id, icon: <Mail aria-hidden="true" />, title: item.name, href: `${base}/analytics/${item.id}`,
          badge: <StatusBadge tone={tones[item.state] ?? "neutral"} label={campaigns.has(`status.${item.state}`) ? campaigns(`status.${item.state}` as "status.sent") : item.state} dot />,
          meta: t("recentMeta", { sent: item.sent === null ? t("hidden") : count(item.sent), clicks: item.clicks === null ? t("hidden") : count(item.clicks) }), data: { "data-recent-send": item.id } }))} />}
    </section>
  </div>;
}

const never = () => () => {};

/**
 * The /newsletter/dashboard route: the phone dashboard below 1024px; a desktop visit shows the Analytics screen. The server does not know the width, so
 * it sends both and the styles show one: a slow phone has its own screen before the scripts have run. Once the width is known only that one stays.
 */
export function NewsletterDashboardScreen({ desktop, ...props }: { tenantId: string; overview: AnalyticsOverview; recent: readonly RecentSend[]; desktop: React.ReactNode }) {
  const mobile = useIsMobile(), known = useSyncExternalStore(never, () => true, () => false);
  return <>
    {(!known || mobile) && <div className="contents lg:hidden"><PhoneNewsletterDashboard {...props} /></div>}
    {(!known || !mobile) && <div className="hidden lg:contents">{desktop}</div>}
  </>;
}
