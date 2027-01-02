/** Derived from Shadcn UI Kit item chart26 (premium), registry retrieved 2026-12-04, approved 2026-12-01 (Studio Admin audit). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { cn } from "@/lib/utils";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import { formatCurrency } from "@/lib/money";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReportTrendCard, type TrendPoint } from "@/components/charts/lazy-charts";

/** Totals are minor units as decimal strings (the ledger's cents). `weeks`: net given per week in minor units, oldest first; null before the ministry existed. */
export type HomeGiving = {
  currency: string;
  totalCents: string;
  gifts: number;
  /** "and €120": what was given in other currencies, written by the server; never added to the figures above. */
  also?: string;
  thisMonthCents: string | null;
  lastMonthCents: string | null;
  weeks: { week: string; cents: number | null }[];
};

/**
 * Giving on the desktop Home: the kit's revenue overview card (a divided row of figures over an area chart) with the ministry's real ledger figures:
 * net raised, recorded gifts, this month and last month, and net given each week. No comparison period, period menu or series toggle (there is one
 * series); the chart, tooltip and screen-reader table come from the shared report trend card. `giving` null: the ledger has no gift yet.
 */
export function HomeGivingCard({ giving, title }: { giving: HomeGiving | null; title: string }) {
  const t = useTranslations("MinistryHome.dashboard"), format = useFormatter(), locale = useLocale();
  if (!giving) {
    return (
      <Card data-testid="report-card-home-giving" className="h-full">
        <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
        <CardContent><p className="text-muted-foreground text-sm">{t("noGifts")}</p></CardContent>
      </Card>
    );
  }
  const money = (major: number) => format.number(major, { style: "currency", currency: giving.currency, maximumFractionDigits: 0 });
  const major = (cents: string) => Number(BigInt(cents)) / 100;
  const stats = [
    { label: t("raised"), value: money(major(giving.totalCents)) },
    { label: t("gifts"), value: format.number(giving.gifts) },
    { label: t("thisMonth"), value: giving.thisMonthCents === null ? t("notAvailable") : money(major(giving.thisMonthCents)) },
    { label: t("lastMonth"), value: giving.lastMonthCents === null ? t("notAvailable") : money(major(giving.lastMonthCents)) },
  ];
  const points: TrendPoint[] = giving.weeks.map((row) => ({ day: row.week, values: { given: row.cents === null ? null : row.cents / 100 }, noData: row.cents === null }));
  return (
    <ReportTrendCard id="home-giving" title={title} description={t("weeklyGiving")} caption={t("givingCaption")} dayHeader={t("week")} points={points}
      series={[{ key: "given", label: t("given"), color: "var(--primary)" }]} variant="area" format={money} axisFormat={(major) => formatCurrency(major, giving.currency, locale, { notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 1 })} legend={false} noDataLabel={t("notAvailable")}>
      <TrendFigures stats={stats} data-home-giving-stats="" />
      {giving.also && <p className="text-muted-foreground text-xs" data-home-also="">{giving.also}</p>}
    </ReportTrendCard>
  );
}

/**
 * The kit card's divided row of figures above the chart (two columns, four from `lg`), shared by the Home giving card and the ledger overview.
 * Extra `data-*` attributes go on the list.
 */
export function TrendFigures({ stats, fourFrom = "lg", ...data }: { stats: readonly { label: string; value: string }[]; /** Where the four figures share one row: `wide` goes by the card's own width, so beside a sidebar or in a frame they never collide. */ fourFrom?: "lg" | "wide" } & { [key: `data-${string}`]: string }) {
  const list = (
    <dl className={cn("grid grid-cols-2 gap-y-4 border-b pb-4", fourFrom === "lg" ? "lg:grid-cols-4" : "@[48rem]/figures:grid-cols-4")} {...data}>
      {stats.map((stat) => (
        <div
          key={stat.label}
          className={cn("space-y-1 border-l px-3 odd:border-l-0 odd:pl-0", fourFrom === "lg" ? "lg:nth-3:border-l lg:nth-3:pl-3" : "@[48rem]/figures:nth-3:border-l @[48rem]/figures:nth-3:pl-3")}
        >
          <dt className="text-muted-foreground text-xs">{stat.label}</dt>
          <dd className="text-xl font-semibold tracking-tight tabular-nums">
            {stat.value}
          </dd>
        </div>
      ))}
    </dl>
  );
  return fourFrom === "wide" ? <div className="@container/figures">{list}</div> : list;
}
