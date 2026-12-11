/** Harvest-owned composition of approved kit-derived parts (Harvest Mobile M8, approved 10 Dec 2026): stat-card12 (PhoneStatPair), chart69 (PhoneViewsChart) and list-block5 (StoreTopItems). No kit code of its own. Notes: docs/ui-sources.md. */
"use client";
import { useFormatter, useTranslations } from "next-intl";
import { ChartNoAxesColumn } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PhoneStatPair, type PhoneStat } from "@/components/social/phone/phone-stat-pair";
import { PhoneViewsChart } from "@/components/social/phone/phone-views-chart";
import { StoreTopItems } from "@/components/store/store-top-items";
import { storeAnalyticsSummary, type StoreAnalyticsReport } from "@/lib/store-analytics";

/**
 * Store analytics (free parts only): the last 30 days of community joins and course and download enrolments, from the aggregate read (#504). A count
 * the database withholds (fewer than 5) is shown as withheld, never as 0. Revenue, Sales and Customers come with the commerce provider.
 */
export function StoreAnalyticsView({ report }: { report: StoreAnalyticsReport }) {
  const t = useTranslations("StoreAnalytics"), format = useFormatter();
  const summary = storeAnalyticsSummary(report);
  const points = report.days.map((day) => ({ day: day.day, value: day.count, availability: day.count === null ? "unavailable" as const : "available" as const }));
  const stat = (key: "enrolments" | "joins", value: number | null, color: string): PhoneStat => ({ key, label: t(key), color, delta: null, points: [],
    reading: { value, availability: value === null ? "unavailable" : "available" }, note: value === null ? t("withheld") : t("range") });
  const range = `${format.dateTime(new Date(`${report.from}T12:00:00Z`), { timeZone: "UTC", month: "short", day: "numeric" })} – ${format.dateTime(new Date(`${report.through}T12:00:00Z`), { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" })}`;
  return <div className="space-y-4" data-store-analytics="">
    <p className="text-xs text-muted-foreground" data-store-range="">{t("range")} · {range}</p>
    <PhoneStatPair stats={[stat("enrolments", summary.enrolments, "var(--chart-1)"), stat("joins", summary.joins, "var(--chart-2)")]} format={(value) => format.number(value)} periodLabel={t("range")} />
    <PhoneViewsChart title={t("perDay")} points={points} timezone="UTC" unavailableLabel={t("noDays")} />
    {summary.top.length
      ? <StoreTopItems title={t("top")} description={t("topRange")} items={summary.top.map((item) => ({ id: item.id, title: item.title, kind: item.kind, kindLabel: t(`kinds.${item.kind}`),
        value: item.count === null ? t("hidden") : format.number(item.count) }))} />
      : <EmptyState icon={ChartNoAxesColumn} illustration="emptyCourses" title={t("empty")} headingLevel={2} size="compact" />}
  </div>;
}
