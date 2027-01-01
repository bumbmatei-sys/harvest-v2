/** Derived from Shadcn UI Kit item kpi-card2 (premium), registry retrieved 2026-12-18, approved 2026-12-17 (project screens, 18 Dec 2026). Local changes: docs/ui-sources.md. */
import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const ticks = 24;

/**
 * One project figure as a card: icon and label, the value (with "of" a total when there is one), and the kit's tick meter for a share. A figure without
 * a total (team members, upcoming events) shows no meter.
 */
export function ProjectMetricCard({ label, icon: Icon, value, of, percent, "data-metric": metric }: { label: string; icon: LucideIcon; value: string; of?: string; percent?: number | null; "data-metric"?: string }) {
  const filled = percent == null ? 0 : Math.round((Math.min(100, Math.max(0, percent)) / 100) * ticks);
  return <Card className="w-full gap-3 py-4" data-metric={metric}>
    <CardContent className="space-y-3 px-4">
      <p className="flex items-center gap-2 text-sm text-muted-foreground max-xl:min-h-10"><Icon className="size-4 shrink-0" aria-hidden="true" /><span className="min-w-0 break-words">{label}</span></p>
      <p className="text-xl font-semibold tracking-tight tabular-nums">{value}{of && <span className="text-sm font-normal text-muted-foreground"> {of}</span>}</p>
      {percent != null && <div className="flex h-2.5 items-end gap-0.5" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)} aria-valuetext={`${value} ${of ?? ""}`.trim()}>
        {Array.from({ length: ticks }, (_, index) => <span key={index} className={cn("flex-1 rounded-full transition-[height,background-color] duration-200 ease-out motion-reduce:transition-none", index < filled ? "h-full bg-primary" : "h-1 bg-border")} />)}
      </div>}
    </CardContent>
  </Card>;
}
