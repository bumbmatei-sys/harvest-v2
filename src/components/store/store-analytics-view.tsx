/** Harvest-owned composition of approved kit-derived parts (Harvest Mobile M8, approved 10 Dec 2026): stat-card12 (PhoneStatPair), chart69 (PhoneViewsChart) and list-block5 (StoreTopItems). No kit code of its own. Notes: docs/ui-sources.md. */
"use client";
import { useFormatter, useTranslations } from "next-intl";
import { ChartColumn } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PhoneStatPair, type PhoneStat } from "@/components/social/phone/phone-stat-pair";
import { PhoneViewsChart } from "@/components/charts/lazy-charts";
import { StoreTopItems } from "@/components/store/store-top-items";
import { storeAnalyticsSummary, type StoreAnalyticsReport } from "@/lib/store-analytics";

/**
 * Store analytics (free parts only): the last 30 days of community joins and course and download enrolments, from the aggregate read (#504). A count
 * the database withholds (fewer than 5) is shown as withheld, never as 0, and a total that includes one is withheld too (storeAnalyticsSummary), so
 * the shown item counts can never be subtracted from a shown total to recover a hidden one. Revenue, Sales and Customers come with the provider.
 */
export function StoreAnalyticsView({ tenantId, report }: { tenantId: string; report: StoreAnalyticsReport }) {
  const t = useTranslations("StoreAnalytics"), format = useFormatter();
  const summary = storeAnalyticsSummary(report);
  // The database withholds a whole day when any cell in it is under 5. A series with no positive day left (every known day 0, the rest withheld)
  // would draw a flat line that hides the activity, so the chart then shows its unavailable state instead.
  const plotted = report.days.some((day) => (day.count ?? 0) > 0);
  const points = report.days.map((day) => ({ day: day.day, value: plotted ? day.count : null, availability: plotted && day.count !== null ? "available" as const : "unavailable" as const }));
  const stat = (key: "enrolments" | "joins", value: number | null, color: string): PhoneStat => ({ key, label: t(key), color, delta: null, points: [],
    reading: { value, availability: value === null ? "unavailable" : "available" }, note: t("range"), missing: value === null ? t("missing") : undefined });
  // Why something is missing is said once, under the range, not on each tile and on the chart.
  const withheld = summary.enrolments === null || summary.joins === null || !plotted;
  const range = `${format.dateTime(new Date(`${report.from}T12:00:00Z`), { timeZone: "UTC", month: "short", day: "numeric" })} – ${format.dateTime(new Date(`${report.through}T12:00:00Z`), { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" })}`;
  return <div className="space-y-4" data-store-analytics="">
    <p className="text-xs text-muted-foreground" data-store-range="">{t("rangeDates", { range: t("range"), dates: range })}{withheld && plotted && <span className="block" data-store-withheld="">{t("withheld")}</span>}</p>
    <PhoneStatPair stats={[stat("enrolments", summary.enrolments, "var(--chart-1)"), stat("joins", summary.joins, "var(--chart-2)")]} format={(value) => format.number(value)} periodLabel={t("range")} />
    {/* With too few people there is no line to draw: say why instead of showing an empty chart. Nothing at all yet is said below. */}
    {plotted ? <PhoneViewsChart title={t("perDay")} points={points} timezone={report.timeZone} unavailableLabel={t("missing")} />
      : summary.top.length > 0 && <div data-store-withheld=""><EmptyState icon={ChartColumn} title={t("withheld")} headingLevel={2} size="compact" /></div>}
    {summary.top.length
      ? <StoreTopItems title={t("top")} description={t("topRange")} items={summary.top.map((item) => ({ id: item.id, title: item.title, kind: item.kind, kindLabel: t(`kinds.${item.kind}`),
        value: item.count === null ? null : format.number(item.count), note: t("hidden"),
        href: `/workspaces/${tenantId}/${item.kind === "community" ? `communities/${item.id}/edit` : `products/${item.id}`}` }))} />
      : <EmptyState illustration="emptyCourses" title={t("empty")} headingLevel={2} size="compact" className="lg:border-0" />}
  </div>;
}
