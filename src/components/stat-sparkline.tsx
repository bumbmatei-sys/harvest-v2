/** Derived from Shadcn UI Kit item stat-card12 (premium), registry retrieved 2026-12-03, approved 2026-11-27, again 2026-12-03 and 2026-12-04 (Harvest Mobile M7, M3b). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { Line, LineChart, YAxis } from "recharts";

import { ChartContainer, type ChartConfig } from "@/components/ui/chart";

export type SparkPoint = { key: string; value: number | null };

/**
 * The kit stat card's thin trend line, shared by the phone stat pair (social analytics) and the Home figure cards. Decorative: the card states
 * the figure in text. It draws one continuous line through the known values only (founder, 11 Dec 2026: never isolated fragments; a missing day is
 * left out, never drawn as zero); one known value is a dot, and with no value at all it draws nothing (`placeholder` keeps the card's height).
 */
export function StatSparkline({ points, label, color, className = "pt-2", placeholder = "h-12" }: {
  points: readonly SparkPoint[]; label: string; color: string; className?: string; placeholder?: string;
}) {
  if (!points.some((point) => point.value !== null)) return placeholder ? <div className={placeholder} aria-hidden="true" /> : null;
  const config = { value: { label, color } } satisfies ChartConfig;
  const known = points.filter((point) => point.value !== null).map((point) => ({ key: point.key, value: point.value }));
  return (
    <div aria-hidden="true" className={className} data-sparkline>
      <ChartContainer config={config} className="aspect-auto h-10 w-full">
        <LineChart accessibilityLayer={false} data={known} margin={{ top: 2, right: 2, bottom: 2, left: 2 }}>
          <YAxis hide domain={["dataMin", "dataMax"]} />
          <Line dataKey="value" type="monotone" stroke="var(--color-value)" strokeWidth={1.75} dot={known.length === 1 ? { r: 2, fill: "var(--color-value)" } : false} connectNulls isAnimationActive={false} />
        </LineChart>
      </ChartContainer>
    </div>
  );
}
