/** Derived from Shadcn UI Kit item kpi-card1 (premium), registry retrieved 2026-12-04, approved 2026-12-01 (Studio Admin audit). Kit code; local changes: docs/ui-sources.md. */
import { type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";

/** `note`: a short real line beside the value (no comparison period exists yet, so no change arrow). */
export type HomeKpi = { id: string; label: string; value: string; note?: string; icon: LucideIcon };

/**
 * The desktop Home KPI row: the kit's one divided card with an icon label, a large value and a short note per figure. Only the figures this member may
 * read are passed in; the columns follow how many there are.
 */
export function HomeKpiStrip({ metrics, label, compact = false, className }: {
  metrics: readonly HomeKpi[]; label: string;
  /** One row of three small figures at every width (the phone ledger totals); icons and notes are left out. */
  compact?: boolean; className?: string;
}) {
  if (compact) return (
    <Card data-home-kpis role="group" aria-label={label} className={cn("grid w-full grid-cols-3 gap-0 py-0", className)}>
      {metrics.map((metric) => (
        <div key={metric.id} data-home-kpi={metric.id} className="flex min-w-0 flex-col gap-0.5 border-r px-3 py-2.5 last:border-r-0">
          <div className="text-muted-foreground truncate text-xs">{metric.label}</div>
          <div className="truncate text-sm font-semibold tracking-tight tabular-nums">{metric.value}</div>
        </div>
      ))}
    </Card>
  );
  return (
    <Card data-home-kpis role="group" aria-label={label}
      className={cn("grid w-full gap-0 py-0 sm:grid-cols-2", metrics.length >= 4 ? "lg:grid-cols-4" : metrics.length === 3 ? "lg:grid-cols-3" : "", className)}>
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
          </div>
        </div>
      ))}
    </Card>
  );
}
