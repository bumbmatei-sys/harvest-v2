/** Derived from Shadcn UI Kit item stat-card17 (premium), registry retrieved 2026-12-10, approved 2026-11-27 (Giving screens; reuse approved 10 Dec 2026 for the Community Live screens). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** One control-room figure (viewers, held comments, open reports, waiting prayer requests): the kit card's header and the large figure with its muted unit. */
export function LiveStatCard({ title, description, value, unit, action, id }: {
  title: string; description?: string; value: number | string; unit?: string; action?: React.ReactNode; id: string;
}) {
  return (
    <Card className="w-full" data-live-stat={id}>
      <CardHeader>
        <CardTitle className="text-sm"><h3 className="truncate">{title}</h3></CardTitle>
        {description && <CardDescription className="text-xs">{description}</CardDescription>}
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-2xl font-semibold tracking-tight tabular-nums" data-live-stat-value={value}>
            {value}
            {unit && <span className="text-muted-foreground ml-1.5 text-sm font-normal">{unit}</span>}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
