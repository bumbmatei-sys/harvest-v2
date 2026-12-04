/** Derived from Shadcn UI Kit item kpi-card4 (premium), registry retrieved 2026-12-04, approved 2026-12-01 (Studio Admin audit). Kit code; local changes: docs/ui-sources.md. */
import { type ReactNode } from "react";

import { cn } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

/** One side of the kit's two-part bar: `share` is its flex weight (any non-negative number); `value` is the formatted figure in the legend. */
export type SplitPart = { label: string; share: number; value: string; swatch: string };

/** The kit's two-part bar with its legend: each part grows by its share; a part with no share draws no bar segment. */
export function SplitBar({ parts, label }: { parts: readonly [SplitPart, SplitPart]; label: string }) {
  return (
    <div className="space-y-2">
      <div role="img" aria-label={label} className="flex h-1.5 gap-1">
        {parts.filter((part) => part.share > 0).map((part) => (
          <div key={part.label} className={cn("rounded-full", part.swatch)} style={{ flexGrow: part.share }} />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        {parts.map((part) => (
          <span key={part.label} className="text-muted-foreground flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("size-2 rounded-full", part.swatch)} />
            {part.label}
            <span className="text-foreground font-medium tabular-nums">
              {part.value}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * A campaign figure card: the kit's plan revenue card (title, short description, a large total with a muted line beside it, then a two-part bar
 * with its legend). `children` replaces the single figure with rows (tasks per department); `empty` shows the shared empty state instead.
 */
export function CampaignSplitCard({ id, title, description, value, note, parts, barLabel, empty, children }: {
  id: string; title: string; description?: string; value?: string; note?: string; parts?: readonly [SplitPart, SplitPart]; barLabel?: string;
  empty?: string; children?: ReactNode;
}) {
  return (
    <Card data-campaign-card={id} className="h-full">
      <CardHeader>
        <CardTitle><h3 className="text-base font-semibold">{title}</h3></CardTitle>
        {description && <CardDescription className="text-xs">{description}</CardDescription>}
      </CardHeader>
      <CardContent className="flex-1 space-y-4">
        {empty ? <Empty className="h-full p-4 md:p-6"><EmptyHeader><EmptyTitle>{empty}</EmptyTitle></EmptyHeader></Empty> : <>
          {value !== undefined && <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight tabular-nums">
              {value}
            </span>
            {note && <span className="text-muted-foreground text-xs">{note}</span>}
          </div>}
          {parts && <SplitBar parts={parts} label={barLabel ?? title} />}
          {children}
        </>}
      </CardContent>
    </Card>
  );
}
