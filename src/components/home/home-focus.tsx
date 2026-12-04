/** Derived from Shadcn UI Kit item list-block30 (premium), registry retrieved 2026-12-04, approved 2026-12-03 (Harvest Mobile M3). Kit code; local changes: docs/ui-sources.md. */
import Link from "next/link";
import { CalendarDays, ChevronRight, Flag, ListChecks } from "lucide-react";

import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";

export type FocusRow = { id: string; kind: "task" | "campaignTask" | "event"; title: string; meta: string; overdue: boolean; href: string };
const icons = { task: ListChecks, campaignTask: Flag, event: CalendarDays } as const;

/**
 * Today's focus on the phone Home: the kit's step list (round marker, title over a short line, chevron) as the prototype's card of rows. The
 * rows are the member's own open tasks due today or overdue and today's events; an overdue row keeps the kit's highlighted current-step fill.
 */
export function HomeFocus({ rows }: { rows: readonly FocusRow[] }) {
  return (
    <Card data-home-focus className="gap-0 rounded-2xl py-0 shadow-none">
      <CardContent className="px-0">
        <ol className="flex flex-col divide-y">
          {rows.map((row) => {
            const Icon = icons[row.kind];
            return (
              <li key={`${row.kind}-${row.id}`}>
                <Link href={row.href} className={cn("hover:bg-muted/50 flex min-h-[54px] items-center gap-3 px-3.5 py-2.5 outline-none transition-colors focus-visible:bg-muted/50", row.overdue && "bg-muted/50")}>
                  <span className="text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full border">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{row.title}</p>
                    <p className={cn("text-xs", row.overdue ? "text-destructive" : "text-muted-foreground")}>{row.meta}</p>
                  </div>
                  <ChevronRight aria-hidden="true" className="text-muted-foreground size-3.5 shrink-0" />
                </Link>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
