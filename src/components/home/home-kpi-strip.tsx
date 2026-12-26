/** Derived from Shadcn UI Kit item kpi-card1 (premium), registry retrieved 2026-12-04, approved 2026-12-01 (Studio Admin audit). Kit code; local changes: docs/ui-sources.md. */
import { type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";

/** `note`: a short real line beside the value (no comparison period exists yet, so no change arrow). */
export type HomeKpi = { id: string; label: string; value: string; note?: string; /** A quiet line of its own (giving in other currencies). */ also?: string; icon: LucideIcon };

/**
 * The desktop Home KPI row: the kit's one divided card with an icon label, a large value and a short note per figure. Only the figures this member may
 * read are passed in; the columns follow how many there are.
 */
export function HomeKpiStrip({ metrics, label }: { metrics: readonly HomeKpi[]; label: string }) {
  return (
    <Card data-home-kpis role="group" aria-label={label}
      className={cn("grid w-full gap-0 py-0 sm:grid-cols-2", metrics.length >= 4 ? "lg:grid-cols-4" : metrics.length === 3 ? "lg:grid-cols-3" : "")}>
      {metrics.map((metric) => (
        <div
          key={metric.id}
          data-home-kpi={metric.id}
          className="flex flex-col gap-2 border-b p-4 last:border-b-0 sm:odd:border-r sm:nth-last-[-n+2]:border-b-0 lg:border-r lg:border-b-0 lg:last:border-r-0"
        >
          <div className="text-muted-foreground flex items-center gap-2 text-sm">
            <metric.icon aria-hidden="true" className="size-4" />
            {metric.label}
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-xl font-semibold tracking-tight tabular-nums">
              {metric.value}
            </span>
            {metric.note && <span className="text-muted-foreground text-xs">{metric.note}</span>}
            {metric.also && <span className="text-muted-foreground basis-full text-xs" data-home-also="">{metric.also}</span>}
          </div>
        </div>
      ))}
    </Card>
  );
}
