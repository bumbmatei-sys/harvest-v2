/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/hotel/components/campaign-overview.tsx. Harvest changes: docs/ui-sources.md. */
"use client";

import type { ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Area, AreaChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

export type TrendSeries = { key: string; label: string; color: string };
/**
 * One UTC day. A null value is a withheld day (fewer than 5): a gap in the line and "Fewer than 5" in the table, never a zero. A point marked
 * `noData` (nothing was recorded that day, e.g. before daily counts began) is a gap too and reads `noDataLabel` in the table.
 */
export type TrendPoint = { day: string; values: Record<string, number | null>; noData?: boolean };

/**
 * A titled card with a multi-line chart over days and the same figures as a table. The chart is hidden from assistive technology because the
 * table carries every number. Shares the card, chart container and tooltip with the other report cards.
 * `variant="area"` draws each series as an area with a light gradient fill (the chart9 kit block, not stacked); `action` sits at the header's end
 * (a range control); `format` writes values (money, for instance) in the axis, tooltip and table; `legend={false}` drops the legend when a slot
 * above the chart already names the series. `period="month"`: each point is a month (`day` is its first day) and reads as one ("Jan", "January
 * 2026") in the axis, tooltip and table.
 */
export function ReportTrendCard({ id, title, description, caption, dayHeader, points, series, noDataLabel, children, variant = "line", action, format: write, axisFormat = write, legend = true, period = "day", curve = "monotone" }: {
  id: string; title: string; description?: string; caption: string; dayHeader: string; points: readonly TrendPoint[]; series: readonly TrendSeries[];
  noDataLabel?: string; children?: ReactNode; variant?: "line" | "area"; action?: ReactNode; format?: (value: number) => string; /** The side numbers, shorter than `format` ("€1M"), so a large amount is not cut. */ axisFormat?: (value: number) => string; legend?: boolean; period?: "day" | "month";
  /** `linear` for counts per day, so the line draws no hills between days. */ curve?: "monotone" | "linear";
}) {
  const t = useTranslations("CrmReports"), format = useFormatter();
  const config = Object.fromEntries(series.map((item) => [item.key, { label: item.label, color: item.color }])) satisfies ChartConfig;
  const day = (value: string, long = false) => format.dateTime(new Date(`${value}T12:00:00Z`), period === "month"
    ? { timeZone: "UTC", ...(long ? { month: "long", year: "numeric" } : { month: "short" }) }
    : { timeZone: "UTC", month: "short", day: "numeric", ...(long ? { year: "numeric" } : {}) });
  const data = points.map((point) => ({ day: point.day, ...Object.fromEntries(series.map((item) => [item.key, point.noData ? undefined : point.values[item.key] ?? undefined])) }));
  const value = (n: number) => write ? write(n) : format.number(n);
  const cell = (point: TrendPoint, key: string) => point.noData ? noDataLabel ?? t("hidden")
    : point.values[key] === null || point.values[key] === undefined ? t("hidden") : value(point.values[key]!);
  const axis = { dataKey: "day", tickLine: false, axisLine: false, tickMargin: 8, minTickGap: 32, tickFormatter: (tick: string) => day(tick) } as const;
  const yAxis = { tickLine: false, axisLine: false, width: write ? 56 : 40, allowDecimals: false,
    tickFormatter: (tick: number) => axisFormat ? axisFormat(tick) : format.number(tick, { notation: "compact" }) } as const;
  const tooltip = <ChartTooltip cursor={false} content={<ChartTooltipContent indicator={variant === "area" ? "dot" : "line"} labelFormatter={(label) => day(String(label), true)}
    formatter={write ? (raw, name) => <div className="flex w-full items-center justify-between gap-4"><span className="text-muted-foreground">{config[String(name)]?.label ?? name}</span>
      <span className="font-medium tabular-nums text-foreground">{write(Number(raw))}</span></div> : undefined} />} />;
  return (
    <Card data-testid={`report-card-${id}`}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {children}
        <div aria-hidden="true" data-testid={`report-chart-${id}`}>
          <ChartContainer config={config} className="aspect-auto h-64 w-full">
            {variant === "area" ? <AreaChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <defs>{series.map((item) => <linearGradient key={item.key} id={`${id}-fill-${item.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={`var(--color-${item.key})`} stopOpacity={0.2} />
                <stop offset="95%" stopColor={`var(--color-${item.key})`} stopOpacity={0} />
              </linearGradient>)}</defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis {...axis} />
              <YAxis {...yAxis} />
              {tooltip}
              {legend && <ChartLegend content={<ChartLegendContent />} />}
              {series.map((item) => <Area key={item.key} dataKey={item.key} type={curve} fill={`url(#${id}-fill-${item.key})`} stroke={`var(--color-${item.key})`} strokeWidth={1.5}
                dot={data.length <= 7} connectNulls={false} isAnimationActive={false} />)}
            </AreaChart> : <LineChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
              <XAxis {...axis} />
              <YAxis {...yAxis} />
              {tooltip}
              {legend && <ChartLegend content={<ChartLegendContent />} />}
              {series.map((item) => <Line key={item.key} dataKey={item.key} type={curve} stroke={`var(--color-${item.key})`} strokeWidth={2} dot={data.length <= 7} connectNulls={false} isAnimationActive={false} />)}
            </LineChart>}
          </ChartContainer>
        </div>
        <table className="sr-only" data-testid={`report-table-${id}`}>
          <caption>{caption}</caption>
          <thead><tr><th scope="col">{dayHeader}</th>{series.map((item) => <th key={item.key} scope="col">{item.label}</th>)}</tr></thead>
          <tbody>{points.map((point) => <tr key={point.day}><th scope="row">{day(point.day, true)}</th>
            {series.map((item) => <td key={item.key}>{cell(point, item.key)}</td>)}</tr>)}</tbody>
        </table>
      </CardContent>
    </Card>
  );
}
