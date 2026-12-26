/** Derived from Shadcn UI Kit item stat-card12 (premium), registry retrieved 2026-12-03, approved 2026-11-27, again 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { StatSparkline } from "@/components/charts/lazy-charts";
import { StatusBadge } from "@/components/status-badge";
import type { Delta, Reading, SeriesPoint } from "@/lib/social/analytics-view";

export type PhoneStat = { key: string; label: string; reading: Reading; delta: Delta | null; points: readonly SeriesPoint[]; signed?: boolean; color: string;
  /** Read in place of "Unavailable" when this figure is missing for a known reason (a withheld small count). */ missing?: string;
  /** Read in place of "No comparison" when there is no change to show (the ledger's "this month" figure). */ note?: string;
  /** This figure's own number format when the pair mixes kinds (money and a count, the phone Ads pair); otherwise the pair's `format`. */ format?: (value: number) => string };

/**
 * A pair of headline figures on phones (Eden 03, prototype Analytics): label, the 28px value, the change against the previous period in colour and a
 * sparkline. A missing reading says "Unavailable"; nothing is drawn as zero.
 */
export function PhoneStatPair({ stats, format: pairFormat, periodLabel }: { stats: readonly PhoneStat[]; format: (value: number) => string; periodLabel: string }) {
  const t = useTranslations("SocialAnalytics.cards");
  return (
    <div className="grid grid-cols-2 gap-3" data-testid="phone-stat-pair">
      {stats.map((stat) => {
        const value = stat.reading.value, format = stat.format ?? pairFormat;
        const shown = value === null ? null : stat.signed && value > 0 ? `+${format(value)}` : format(value);
        const change = stat.delta === null ? null : stat.delta.percent !== null ? `${stat.delta.percent > 0 ? "+" : ""}${Math.round(stat.delta.percent * 10) / 10}%` : `${stat.delta.difference > 0 ? "+" : ""}${format(stat.delta.difference)}`;
        return (
          <Card key={stat.key} className="gap-2 rounded-2xl py-3.5" data-testid="stat-card" data-metric={stat.label}>
            <CardContent className="space-y-1 px-3.5">
              <dl className="space-y-1">
              <dt className="text-muted-foreground truncate text-[13px]">{stat.label}</dt>
              <dd className="space-y-1">
                {shown === null
                  ? <span className="text-muted-foreground block text-xl font-semibold" data-testid="stat-unavailable">{stat.missing ?? t("unavailable")}</span>
                  : <span className="block text-[28px] leading-tight font-semibold tracking-tight tabular-nums" data-testid="stat-value">{shown}</span>}
                <span className={cn("flex min-h-5 items-center gap-1.5 text-xs", stat.delta === null ? "text-muted-foreground" : stat.delta.direction === "down" ? "text-destructive" : stat.delta.direction === "up" ? "text-success" : "text-muted-foreground")}>
                  {change ? <><span className="tabular-nums">{change}</span><span className="sr-only">{t(stat.delta!.direction === "up" ? "increased" : stat.delta!.direction === "down" ? "decreased" : "unchanged", { period: periodLabel })}</span></> : stat.note ?? t("noComparison")}
                  {stat.reading.availability === "partial" && <StatusBadge tone="warning" label={t("partial")} />}
                </span>
              </dd>
              </dl>
              {/* The chart code loads after the card: hold its height so nothing below moves. */}
              <div className="min-h-12"><StatSparkline points={stat.points.map((point) => ({ key: point.day, value: point.value }))} label={stat.label} color={stat.color} /></div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
