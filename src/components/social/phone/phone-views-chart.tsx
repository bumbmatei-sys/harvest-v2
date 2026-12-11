/** Derived from Shadcn UI Kit item chart69 (premium), registry retrieved 2026-12-03, approved 2026-11-27, again 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { Area, AreaChart, YAxis } from "recharts";
import { useFormatter, useTranslations } from "next-intl";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { hasAnyValue, type SeriesPoint } from "@/lib/social/analytics-view";

const chartConfig = { value: { label: "", color: "var(--chart-1)" } } satisfies ChartConfig;

/** "Views per day" (Eden 03): the exposure series as one continuous area with the first and last dates under it. A day without a reading is bridged by the line (never drawn as 0) and reads Unavailable in the table. */
export function PhoneViewsChart({ title, points, timezone, unavailableLabel }: { title: string; points: readonly SeriesPoint[]; timezone: string; /** Replaces the social "unavailable for these accounts" line (Store analytics). */ unavailableLabel?: string }) {
  const t = useTranslations("SocialAnalytics.series"), format = useFormatter();
  const day = (value: string, style: "short" | "long") => format.dateTime(new Date(`${value}T12:00:00Z`), { timeZone: "UTC", month: "short", day: "numeric", ...(style === "long" ? { year: "numeric" } : {}) });
  const data = React.useMemo(() => points.map((point) => ({ day: point.day, value: point.value })), [points]);
  const first = points[0]?.day, last = points.at(-1)?.day;
  return (
    <Card className="w-full gap-3 rounded-2xl py-4" data-testid="phone-views-chart">
      <CardHeader className="px-4">
        <CardTitle className="text-muted-foreground text-sm font-normal">{title}</CardTitle>
        <CardDescription className="sr-only">{t("subtitle", { metric: title, zone: timezone })}</CardDescription>
      </CardHeader>
      <CardContent className="px-4">
        {hasAnyValue(points) ? (
          <ChartContainer config={chartConfig} className="aspect-auto h-44 w-full" data-testid="series-chart">
            <AreaChart data={data} margin={{ top: 8, right: 2, bottom: 0, left: 2 }}>
              <defs>
                <linearGradient id="phone-views-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-value)" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="var(--color-value)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <YAxis hide domain={[0, "auto"]} />
              <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="line" labelFormatter={(_, payload) => day(String(payload?.[0]?.payload?.day ?? ""), "long")} />} />
              <Area dataKey="value" type="linear" stroke="var(--color-value)" strokeWidth={2} fill="url(#phone-views-fill)" connectNulls dot={data.filter((point) => point.value !== null).length <= 3} isAnimationActive={false} />
            </AreaChart>
          </ChartContainer>
        ) : (
          <div className="text-muted-foreground flex h-44 items-center justify-center rounded-lg border border-dashed px-4 text-center text-sm" data-testid="series-unavailable">{unavailableLabel ?? t("unavailable")}</div>
        )}
        {first && last && <div className="text-muted-foreground mt-3 flex items-center justify-between text-xs" aria-hidden="true"><span>{day(first, "short")}</span><span>{day(last, "short")}</span></div>}
        <table className="sr-only">
          <caption>{t("tableCaption", { metric: title })}</caption>
          <thead><tr><th scope="col">{t("day")}</th><th scope="col">{title}</th></tr></thead>
          <tbody>{points.map((point) => <tr key={point.day}><th scope="row">{day(point.day, "long")}</th><td>{point.value === null ? t("unavailableValue") : format.number(point.value)}</td></tr>)}</tbody>
        </table>
      </CardContent>
    </Card>
  );
}
