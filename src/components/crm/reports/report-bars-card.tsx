/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/ai-analytics/components/usage-by-model-card.tsx. Harvest changes: docs/ui-sources.md. */
"use client";

import type { ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Bar, BarChart, XAxis, YAxis } from "recharts";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type ReportBar = { key: string; label: string; /** One figure per series; null is withheld (fewer than 5). */ values: Record<string, number | null> };
export type ReportSeries = { key: string; label: string; color: string };

/** A name on up to two lines of 17 characters, ending with an ellipsis only when it is longer than that. */
export function twoLines(label: string, width = 17): string[] {
  const lines: string[] = [""];
  for (const word of label.split(/\s+/)) {
    const last = lines.length - 1, joined = lines[last] ? `${lines[last]} ${word}` : word;
    if (joined.length <= width || !lines[last]) lines[last] = joined; else lines.push(word);
  }
  const shown = lines.slice(0, 2).map((line) => line.length > width ? `${line.slice(0, width - 1)}…` : line);
  if (lines.length > 2 && !shown[1].endsWith("…")) shown[1] = `${shown[1].slice(0, width - 1)}…`;
  return shown;
}

function WrappedTick({ x = 0, y = 0, payload }: { x?: number; y?: number; payload?: { value: string } }) {
  const lines = twoLines(payload?.value ?? "");
  return <text x={x} y={y} textAnchor="end" className="fill-muted-foreground text-xs">
    {lines.map((line, index) => <tspan key={index} x={x} dy={index === 0 ? (lines.length === 1 ? "0.35em" : "-0.25em") : "1.15em"}>{line}</tspan>)}
  </text>;
}

/**
 * A titled card with a horizontal bar chart and the same figures as a table. Withheld figures are never drawn (no zero-length bar): the table
 * reads "Fewer than 5" for them. The chart is hidden from assistive technology because the table carries every number. `format` writes the
 * figures (money, for instance) in the tooltip and table; `empty` replaces the chart and table when there is no row. Axis labels longer than the
 * axis are shortened with an ellipsis (the table keeps the full label).
 */
export function ReportBarsCard({ id, title, description, caption, keyHeader, rows, series, action, format: write, empty, helper = false, wrapLabels = false }: {
  /** Long names go on two lines in the chart and wrap in the table, instead of being shortened. */ wrapLabels?: boolean;
  /** The description only explains the card: on a phone it is left to screen readers (no helper paragraphs). */ helper?: boolean;
  action?: ReactNode; id: string; title: string; description: string; caption: string; keyHeader: string; rows: readonly ReportBar[]; series: readonly ReportSeries[];
  format?: (value: number) => string; empty?: ReactNode;
}) {
  const t = useTranslations("CrmReports"), format = useFormatter();
  const config = Object.fromEntries(series.map((item) => [item.key, { label: item.label, color: item.color }])) satisfies ChartConfig;
  const data = rows.map((row) => ({ name: row.label, ...Object.fromEntries(series.map((item) => [item.key, row.values[item.key] ?? undefined])) }));
  const drawn = rows.some((row) => series.some((item) => (row.values[item.key] ?? 0) > 0));
  const tick = (label: string) => label.length > 14 ? `${label.slice(0, 13)}…` : label;
  return (
    <Card className="h-full" data-testid={`report-card-${id}`}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription className={helper ? "max-lg:sr-only" : undefined}>{description}</CardDescription>
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {rows.length === 0 && empty ? empty : <>
        {drawn && (
          <div aria-hidden="true" data-testid={`report-chart-${id}`}>
            <ChartContainer config={config} className="aspect-auto w-full" style={{ height: 28 + rows.length * (series.length > 1 || wrapLabels ? 44 : 32) }}>
              <BarChart accessibilityLayer={false} layout="vertical" data={data} margin={{ top: 0, right: 12, bottom: 0, left: 0 }} barGap={2}>
                <XAxis type="number" hide allowDecimals={false} />
                <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} width={wrapLabels ? 148 : 96} tickMargin={4} interval={wrapLabels ? 0 : undefined} {...(wrapLabels ? { tick: <WrappedTick /> } : { tickFormatter: tick })} />
                <ChartTooltip cursor={false} content={<ChartTooltipContent formatter={write ? (raw, name) => <div className="flex w-full items-center justify-between gap-4">
                  <span className="text-muted-foreground">{config[String(name)]?.label ?? name}</span><span className="font-medium tabular-nums text-foreground">{write(Number(raw))}</span></div> : undefined} />} />
                {series.map((item) => <Bar key={item.key} dataKey={item.key} fill={`var(--color-${item.key})`} radius={4} barSize={series.length > 1 ? 12 : 18} isAnimationActive={false} />)}
              </BarChart>
            </ChartContainer>
          </div>
        )}
        <Table data-testid={`report-table-${id}`}>
          <caption className="sr-only">{caption}</caption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{keyHeader}</TableHead>
              {series.map((item) => <TableHead key={item.key} scope="col" className="text-right">{item.label}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.key}>
                <TableHead scope="row" className={wrapLabels ? "font-medium break-words whitespace-normal" : "font-medium"}>{row.label}</TableHead>
                {series.map((item) => {
                  const value = row.values[item.key];
                  return <TableCell key={item.key} className={value === null || value === undefined ? "text-muted-foreground text-right" : "text-right tabular-nums"} data-testid={value === null || value === undefined ? "report-hidden" : "report-value"}>
                    {value === null || value === undefined ? t("hidden") : write ? write(value) : format.number(value)}
                  </TableCell>;
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </>}
      </CardContent>
    </Card>
  );
}
