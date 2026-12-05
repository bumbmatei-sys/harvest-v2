/** Derived from Shadcn UI Kit item stat-card7 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (public catalog screens). Local changes: docs/ui-sources.md. */
"use client";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

/** One figure of the access screen: a name, the value, what it is out of (null when withheld or unknown) and how full that is. */
export type AccessStat = { id: string; name: string; value: string; limit: string | null; percentage: number; note?: string };

/**
 * The status tiles under "Who can open this" (kit item stat-card7: a name, the figure "of" its limit, a thin progress bar and the share used). The kit's
 * "near limit" flag is not used (a share of members is not a quota). The figures are counts the server already withheld when small, so a withheld figure
 * arrives as text, never as a number.
 */
export function AccessStats({ stats, ofLabel, shareLabel }: { stats: readonly AccessStat[]; ofLabel: (limit: string) => string; shareLabel: (percent: string) => string }) {
  return <div className="grid gap-4 sm:grid-cols-2" data-access-stats="">
    {stats.map((item) => <Card key={item.id}>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{item.name}</p>
        <p className="text-xl font-semibold tracking-tight tabular-nums">
          {item.value}{item.limit && <span className="text-sm font-normal text-muted-foreground"> {ofLabel(item.limit)}</span>}
        </p>
        <div className="space-y-2">
          <Progress value={item.percentage} aria-label={item.name} className="h-1.5" />
          <p className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">{item.note ?? shareLabel(item.percentage.toFixed(0))}</p>
        </div>
      </CardContent>
    </Card>)}
  </div>;
}
