/** Derived from Shadcn UI Kit item kpi-card1 (premium), registry retrieved 2026-12-04, approved 2026-12-03 (Harvest Mobile M3). Kit code; local changes: docs/ui-sources.md. */
import { type LucideIcon } from "lucide-react";

import { Card } from "@/components/ui/card";
import { StatSparkline, type SparkPoint } from "@/components/charts/lazy-charts";

/** `trend`: the weekly line under the figure (the shared stat-card12 sparkline) in the figure's accent colour; absent, no line. */
export type HomeFigure = { id: string; label: string; value: string; note: string; /** A quiet line of its own under the note (giving in other currencies). */ also?: string; icon: LucideIcon; trend?: { points: SparkPoint[]; color: string };
  /** No data yet (founder rule, 4 Dec 2026): the card keeps its label and shows this short line instead of the figure, note and line. */ empty?: string };

/**
 * The ministry's headline figures as the prototype's pair of cards (two columns, 10px apart): the kit's icon label, large value and the note under
 * it, then the figure's weekly trend line (prototype `.hv-metric` sparkline). Only the figures this member may read are passed in; one figure
 * takes the whole row.
 */
/** One known week is drawn as a flat line (the reference always draws a line), not a dot. */
const flat = (points: SparkPoint[]) => { const known = points.filter((point) => point.value !== null); return known.length === 1 ? [...points, { ...known[0], key: `${known[0].key}-flat` }] : points; };

export function HomeFigures({ figures }: { figures: readonly HomeFigure[] }) {
  return <div data-home-figures className="grid grid-cols-2 gap-2.5">
    {figures.map((metric) => (
      <Card key={metric.id} data-home-figure={metric.id} className="gap-0 rounded-2xl py-0 only:col-span-2 [[data-unified-phone]_&]:max-lg:rounded-[17px]">
        <div className="flex flex-col gap-1 px-[13px] pt-[13px] pb-2.5">
          <div className="text-muted-foreground flex items-center gap-2 text-xs">
            <metric.icon aria-hidden="true" className="size-3.5" />
            {metric.label}
          </div>
          {metric.empty ? <span data-home-figure-empty className="text-muted-foreground pt-1 pb-1 text-sm">{metric.empty}</span> : <>
            <span className="text-[26px] leading-tight font-semibold tracking-tight tabular-nums [[data-unified-phone]_&]:max-lg:my-1.5 [[data-unified-phone]_&]:max-lg:text-[22px] [[data-unified-phone]_&]:max-lg:font-bold [[data-unified-phone]_&]:max-lg:tracking-[-0.7px]">
              {metric.value}
            </span>
            <span className="text-accent-sage text-xs">{metric.note}</span>
            {metric.also && <span className="text-muted-foreground text-xs" data-home-also="">{metric.also}</span>}
            {metric.trend && <StatSparkline points={flat(metric.trend.points)} label={metric.label} color={metric.trend.color} className="pt-3" placeholder="" />}
          </>}
        </div>
      </Card>
    ))}
  </div>;
}
