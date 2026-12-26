/** Derived from Shadcn UI Kit item dashboards-block9 (premium), registry retrieved 2026-12-04, approved 2026-12-01 (Studio Admin audit). Kit code; local changes: docs/ui-sources.md. */
import Link from "next/link";
import { type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

/** `tone`: the badge dot (the kit's priority dot): destructive for overdue, warning for due today, muted otherwise. */
export type HomeListRow = { id: string; title: string; badge: string; tone: "overdue" | "today" | "later"; when: string; href: string; /** An event: its day as a small tile, in place of the badge. */ date?: { month: string; day: string } };

const toneStyles: Record<HomeListRow["tone"], string> = {
  overdue: "bg-destructive",
  today: "bg-warning",
  later: "bg-muted-foreground",
};

/**
 * The kit dashboard's Tasks card (components/recent-tasks.tsx) as a linked list on the desktop Home: divided rows with the title, a badge with the
 * kit's coloured dot and the due line. Used for the member's own open tasks and for the next events. No checkboxes (tasks are completed on their
 * own pages), no tooltip and no add button; "See all" opens the full list. An empty list shows the shared empty state.
 */
export function HomeListCard({ id, title, rows, empty, emptyIcon: EmptyIcon, seeAll }: {
  id: string; title: string; rows: readonly HomeListRow[]; empty: string; emptyIcon: LucideIcon; seeAll?: { href: string; label: string };
}) {
  return (
    <Card data-home-list={id} className="h-full gap-2">
      <CardHeader>
        <CardTitle><h2 id={`home-${id}`} className="text-base font-semibold">{title}</h2></CardTitle>
        {seeAll && <CardAction>
          <Button asChild variant="ghost" size="sm" className="text-muted-foreground"><Link href={seeAll.href} aria-describedby={`home-${id}`}>{seeAll.label}</Link></Button>
        </CardAction>}
      </CardHeader>
      <CardContent className="flex-1">
        {rows.length === 0 ? <Empty className="h-full p-4 md:p-6"><EmptyHeader><EmptyMedia variant="icon"><EmptyIcon aria-hidden="true" /></EmptyMedia><EmptyTitle>{empty}</EmptyTitle></EmptyHeader></Empty>
          : <ul className="divide-y">
            {rows.map((row) => (
              <li key={row.id}>
                <Link href={row.href} className="hover:bg-muted/50 -mx-2 flex min-h-11 items-start gap-3 rounded-md px-2 py-3 outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  {row.date && <span aria-hidden="true" data-date-tile="" className="bg-muted flex size-11 shrink-0 flex-col items-center justify-center rounded-lg leading-none">
                    <span className="text-muted-foreground text-xs uppercase">{row.date.month}</span><span className="mt-0.5 text-base font-semibold tabular-nums">{row.date.day}</span></span>}
                  <div className="min-w-0 space-y-1">
                    <p className="truncate text-sm font-medium">{row.title}</p>
                    <div className="flex items-center gap-2 pt-1">
                      {!row.date && <Badge variant="outline" className="gap-1.5">
                        <span aria-hidden="true" className={cn("size-1.5 rounded-full", toneStyles[row.tone])} />
                        {row.badge}
                      </Badge>}
                      <span className={cn("text-xs", row.tone === "overdue" ? "text-destructive" : "text-muted-foreground")}>{row.when}</span>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>}
      </CardContent>
    </Card>
  );
}
