/** Harvest-owned: the one row shape of the booking screens (a tile or initials, two lines, something at the end), inside a soft card. No kit code of its own. */
"use client";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export const bookingCard = "overflow-hidden rounded-2xl border bg-card shadow-soft";
export function Card({ children, className, ...props }: React.ComponentProps<"ul">) {
  return <ul className={cn(bookingCard, className)} {...props}>{children}</ul>;
}
export function Row({ lead, title, line, end, onClick, ...props }: { lead: ReactNode; title: ReactNode; line?: ReactNode; end?: ReactNode; onClick?: () => void } & Record<`data-${string}`, string | undefined>) {
  const body = <>{lead}<span className="min-w-0 flex-1"><span className="block truncate text-base font-semibold">{title}</span>{line && <span className="block truncate text-sm text-muted-foreground">{line}</span>}</span></>;
  return <li className="border-b border-[var(--hv-row-line)] last:border-b-0" {...props}>
    {onClick ? <button type="button" onClick={onClick} className="flex min-h-16 w-full items-center gap-3 px-3.5 py-2 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
      {body}{end ?? <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />}</button>
      : <div className="flex min-h-16 items-center gap-3 px-3.5 py-2">{body}{end}</div>}
  </li>;
}
export function Initials({ name, className }: { name: string; className?: string }) {
  return <span aria-hidden="true" className={cn("flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary", className)}>
    {name.trim().split(/\s+/).slice(0, 2).map((word) => [...word][0]?.toUpperCase() ?? "").join("")}</span>;
}
