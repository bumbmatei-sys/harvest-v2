/** Derived from Shadcn UI Kit item chart9 (premium), registry retrieved 2026-12-04, approved 2026-12-01 (Studio Admin audit). Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { TrendFigures } from "./home-giving-card";
import { ReportTrendCard, type TrendPoint, type TrendSeries } from "@/components/charts/lazy-charts";

/** Weekly points: the kit's 7D/30D/90D toggle becomes the last 4 or 12 weeks (the Home series are weekly). */
const ranges = { "4w": 4, "12w": 12 } as const;
type RangeKey = keyof typeof ranges;

/**
 * A weekly trend on the desktop Home: the kit's projects-overview card (title, range toggle in the header, light gradient areas) drawn by the shared
 * report trend card, which also carries every figure in a screen-reader table and keeps withheld weeks as gaps. `empty` replaces the chart when no
 * week has a figure to show.
 */
export function HomeTrendCard({ id, title, caption, points, series, empty, figures }: {
  id: string; title: string; caption: string; points: readonly TrendPoint[]; series: readonly TrendSeries[]; empty?: string; /** Totals above the chart, as on the Giving card. */ figures?: readonly { label: string; value: string }[];
}) {
  const t = useTranslations("MinistryHome.dashboard");
  const [timeRange, setTimeRange] = React.useState<RangeKey>("12w");
  const filteredData = points.slice(-ranges[timeRange]);
  const toggle = (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      spacing={0}
      value={timeRange}
      onValueChange={(value) => value && setTimeRange(value as RangeKey)}
      aria-label={t("range")}
    >
      {(Object.keys(ranges) as RangeKey[]).map((key) => (
        <ToggleGroupItem key={key} value={key} className="px-2.5" aria-label={t(`ranges.${key}.long`)}>
          {t(`ranges.${key}.short`)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
  if (empty) return <ReportCardShell id={id} title={title} empty={empty} />;
  return <ReportTrendCard id={id} title={title} description={t(`ranges.${timeRange}.long`)} caption={caption} dayHeader={t("week")} points={filteredData}
    series={series} variant="area" action={toggle}>{figures && <TrendFigures stats={figures} data-home-people-stats="" />}</ReportTrendCard>;
}

/** The same card with the shared empty state instead of the chart. */
function ReportCardShell({ id, title, empty }: { id: string; title: string; empty: string }) {
  return (
    <Card data-testid={`report-card-${id}`} className="h-full">
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent className="flex-1"><Empty className="h-full p-4 md:p-6"><EmptyHeader><EmptyTitle>{empty}</EmptyTitle></EmptyHeader></Empty></CardContent>
    </Card>
  );
}
