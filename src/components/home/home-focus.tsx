/** Derived from Shadcn UI Kit item list-block30 (premium), registry retrieved 2026-12-04, approved 2026-12-03 (Harvest Mobile M3). Kit code; local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { CalendarDays, ChevronRight, Flag, ListChecks } from "lucide-react";

import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { HomeRowSheet, type RowAction } from "./home-row-sheet";

export type FocusRow = { context?: string; at?: string | null; allDay?: boolean; time?: string; /** The phone Calendar's Recent order. */ updatedAt?: string; id: string; kind: "task" | "campaignTask" | "event"; title: string; meta: string; overdue: boolean; href: string };
const icons = { task: ListChecks, campaignTask: Flag, event: CalendarDays } as const;

/**
 * Today's focus on the phone Home: the kit's step list (round marker, title over a short line, chevron) as the prototype's card of rows. The
 * rows are the member's own open tasks due today or overdue and today's events; an overdue row keeps the kit's highlighted current-step fill.
 */
export type HomeSheetConfig = { tenantId: string; open: string; complete: string; event: string; today: string };
export function HomeFocus({ rows, sheet }: { rows: readonly FocusRow[]; /** The unified phone: a tap opens a sheet (Open, and Mark complete for a task) instead of navigating. */ sheet?: HomeSheetConfig }) {
  return (
    <Card data-home-focus className="gap-0 rounded-2xl py-0 [[data-unified-phone]_&]:max-lg:rounded-[17px]">
      <CardContent className="px-0">
        <ol className="flex flex-col divide-y">
          {rows.map((row) => {
            const Icon = icons[row.kind];
            return (
              <li key={`${row.kind}-${row.id}`}>
                {sheet ? <HomeRowSheet title={row.title} href={row.href} detail={row.meta} actions={focusActions(row, sheet)} data-home-sheet-row={row.kind} className={cn("hover:bg-muted/50 min-h-[54px] gap-[11px] px-[13px] py-[13px] outline-none transition-colors focus-visible:bg-muted/50", row.overdue && !sheet && "bg-muted/50")}>{body(row, Icon, sheet)}</HomeRowSheet>
                : <Link href={row.href} className={cn("hover:bg-muted/50 flex min-h-[54px] items-center gap-3 px-3.5 py-2.5 outline-none transition-colors focus-visible:bg-muted/50", row.overdue && "bg-muted/50")}>{body(row, Icon)}</Link>}
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}

/** Marks a CRM task done through its own endpoint (it needs the task's current version). Resolves to whether it worked. */
export async function completeTask(tenantId: string, taskId: string): Promise<boolean> {
  const url = `/api/workspaces/${tenantId}/crm/tasks/${taskId}`;
  const task = await fetch(url, { cache: "no-store" }); if (!task.ok) return false;
  const { version } = await task.json() as { version: number };
  return (await fetch(url, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: "done", version }) })).ok;
}

/** A CRM task completes through its own endpoint (it needs the task's current version); campaign tasks and events only open. */
function focusActions(row: FocusRow, sheet: HomeSheetConfig): RowAction[] {
  const open: RowAction = { id: "open", label: sheet.open, href: row.href };
  if (row.kind !== "task") return [open];
  return [{ id: "complete", label: sheet.complete, primary: true, run: () => completeTask(sheet.tenantId, row.id) }, open];
}

function body(row: FocusRow, Icon: (typeof icons)[FocusRow["kind"]], sheet?: HomeSheetConfig) {
  // The unified phone Home (founder's reference): an event is its time over "Today" with a blue rule, a task a 20px open circle.
  if (sheet && row.kind === "event" && row.time) return <>
    <span className="flex min-w-[54px] flex-col self-stretch justify-center border-e-[3px] border-[var(--hv-blue)]/70 pe-2"><span className="text-[13px] font-[650]">{row.time}</span><span className="text-muted-foreground text-xs">{sheet.today}</span></span>
    <div className="min-w-0 flex-1"><p className="truncate text-sm leading-[1.35] font-[550]">{row.title}</p><p className="text-muted-foreground mt-[3px] text-xs">{sheet.event}</p></div>
    <ChevronRight aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
  </>;
  if (sheet) return <>
    <span aria-hidden="true" className="size-5 shrink-0 rounded-full border-[1.6px] border-muted-foreground/60" />
    <div className="min-w-0 flex-1"><p className="truncate text-sm leading-[1.35] font-[550]">{row.title}</p><p className="text-muted-foreground mt-[3px] text-xs">{row.meta}</p></div>
    <ChevronRight aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
  </>;
  return <>
                  <span className="text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full border">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{row.title}</p>
                    <p className={cn("text-xs", row.overdue ? "text-destructive" : "text-muted-foreground")}>{row.meta}</p>
                  </div>
                  <ChevronRight aria-hidden="true" className="text-muted-foreground size-3.5 shrink-0" />
  </>;
}

/**
 * An empty Home section on the phone (founder rule, 4 Dec 2026: show the section, never hide it for having no data): the same rounded card as
 * the focus list holding one short muted line, so an empty section keeps the page's rhythm.
 */
export function HomeEmptyCard({ id, text, link }: { id: string; text: string; /** Desktop only: the one useful way out of the empty state. */ link?: { href: string; label: string } }) {
  return (
    <Card data-home-empty={id} className="gap-0 rounded-2xl py-0">
      <CardContent className="flex min-h-[54px] flex-wrap items-center gap-x-3 px-3.5 py-2.5">
        <p className="text-muted-foreground text-sm">{text}</p>
        {link && <Link href={link.href} prefetch={false} className="text-primary hidden min-h-11 items-center text-sm font-medium outline-none focus-visible:underline lg:inline-flex">{link.label}</Link>}
      </CardContent>
    </Card>
  );
}
