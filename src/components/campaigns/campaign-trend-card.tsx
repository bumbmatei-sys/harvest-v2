/** Derived from Shadcn UI Kit item chart7 (premium), registry retrieved 2026-12-04, approved 2026-12-01 (Studio Admin audit). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { ReportTrendCard, type TrendPoint, type TrendSeries } from "@/components/crm/reports/report-trend-card";

/** `swatch`: the series dot beside its total (a theme token class matching the series colour). */
export type CampaignSeries = TrendSeries & { swatch: string };
const rangeDays = [7, 30] as const;

/**
 * A daily campaign chart: the kit's campaign overview card (a range select in the header, each series' total with its colour dot, then the lines)
 * drawn by the shared report trend card, which keeps withheld days (fewer than 5) as gaps and lists every day in a screen-reader table. A total adds
 * only the days shown; when a day in range is withheld the total says so. `ranged`: offer the 7 or 30 day select (daily series); off for event days.
 * No download button or comparison with a previous period (none is stored). With no figure to show the card holds the shared empty state.
 */
export function CampaignTrendCard({ id, title, caption, dayHeader, points, series, ranged = false, empty }: {
  id: string; title: string; caption: string; dayHeader: string; points: readonly TrendPoint[]; series: readonly CampaignSeries[]; ranged?: boolean; empty: string;
}) {
  const t = useTranslations("CampaignCharts"), format = useFormatter();
  const [dateRange, setDateRange] = useState<string>("30");
  const shown = ranged ? points.slice(-Number(dateRange)) : points;
  // Nothing to draw: no points, or every day withheld (under 5 is never shown, so a quiet campaign reads as empty, not as zeros).
  if (points.every((point) => series.every((item) => point.values[item.key] === null || point.values[item.key] === undefined))) {
    return (
      <Card data-testid={`report-card-${id}`} className="h-full">
        <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
        <CardContent className="flex-1"><Empty className="h-full p-4 md:p-6"><EmptyHeader><EmptyTitle>{empty}</EmptyTitle></EmptyHeader></Empty></CardContent>
      </Card>
    );
  }
  const select = ranged ? (
    <Select value={dateRange} onValueChange={setDateRange}>
      <SelectTrigger size="sm" aria-label={t("range")} className="max-lg:min-h-11">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {rangeDays.map((days) => <SelectItem key={days} value={String(days)}>{t("lastDays", { days })}</SelectItem>)}
      </SelectContent>
    </Select>
  ) : undefined;
  return (
    <ReportTrendCard id={id} title={title} caption={caption} dayHeader={dayHeader} points={shown} series={series} action={select} legend={false}>
      <div className="flex flex-wrap items-end gap-x-8 gap-y-3" data-campaign-totals>
        {series.map((item) => {
          const values = shown.map((point) => point.values[item.key]);
          const withheld = values.some((value) => value === null), none = values.every((value) => value === null);
          return (
            <div key={item.key} className="flex flex-col gap-1" data-campaign-total={item.key}>
              <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
                <span aria-hidden="true" className={cn("size-2 rounded-full", item.swatch)} />
                {item.label}
              </span>
              <span className="text-xl font-semibold tracking-tight tabular-nums">
                {none ? t("allWithheld") : format.number(values.reduce<number>((sum, value) => sum + (value ?? 0), 0))}
              </span>
              {withheld && !none && <span className="text-muted-foreground text-xs">{t("shownDaysOnly")}</span>}
            </div>
          );
        })}
      </div>
    </ReportTrendCard>
  );
}
