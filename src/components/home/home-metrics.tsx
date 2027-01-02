"use client";
import Link from "next/link";
import { CalendarDays, ListChecks, MessageCircle, UsersRound, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type HomeMetric = { id: "tasks" | "followUps" | "messages" | "events"; label: string; count: number; sub: string; href: string; /** Something here really is overdue. */ alert?: boolean };

const icons: Record<HomeMetric["id"], LucideIcon> = { tasks: ListChecks, followUps: UsersRound, messages: MessageCircle, events: CalendarDays };

/**
 * The ministry Home's counts as one flat row (founder, "Minimal metrics"): no card, no colored tile, no shadow; a neutral line icon, the number, a short
 * label and a second line, with a hairline between neighbours. Each is its own link. Those the person may read share the width, and with very large
 * text they wrap rather than squeeze. Home only: Tasks keeps `PhoneQuickCards`.
 */
export function HomeMetrics({ metrics, className }: { metrics: readonly HomeMetric[]; className?: string }) {
  if (metrics.length === 0) return null;
  return <div data-home-quick="" className={cn("overflow-hidden", className)}>
    {/* One pixel to the left, so the first column of every line loses its divider under the edge. */}
    <ul className="-ms-px grid grid-cols-[repeat(auto-fit,minmax(min(4.25rem,100%),1fr))] gap-y-2">
      {metrics.map((metric) => {
        const Icon = icons[metric.id];
        return <li key={metric.id} className="min-w-0 border-s border-border/70">
          <Link href={metric.href} prefetch={false} data-home-quick-card={metric.id}
            className="flex h-full min-h-11 flex-col items-center gap-0.5 px-0.5 py-1.5 text-center outline-none focus-visible:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
            <Icon aria-hidden="true" strokeWidth={1.75} className="size-[18px] text-muted-foreground" />
            <span className="text-[22px] leading-7 font-semibold tabular-nums">{metric.count}</span>
            <span className="max-w-full text-xs leading-4 font-medium break-words">{metric.label}</span>
            <span className={cn("max-w-full text-xs leading-4 break-words", metric.alert ? "font-medium text-destructive" : "text-muted-foreground")}>{metric.sub}</span>
          </Link>
        </li>;
      })}
    </ul>
  </div>;
}
