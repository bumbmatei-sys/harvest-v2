/** Harvest-owned: the pieces shared by the drawn file screens (docs/design/reference/ministry-tools): the set-up card, the count tiles, a person's row and the two columns. No kit code. */
"use client";
import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import { cn } from "@/lib/utils";

export const screenCard = "overflow-hidden rounded-2xl border bg-card shadow-soft";
/** A row of a list card: its line under it, and room for a thumb. */
export const screenRow = "border-b border-[var(--hv-row-line)] last:border-b-0";

/** The set-up card on the left (on top on a phone) and the counts and rows in a soft panel beside it. */
export function ScreenColumns({ side, children }: { side: React.ReactNode; children: React.ReactNode }) {
  return <div className="mx-auto grid w-full min-w-0 max-w-xl gap-4 lg:max-w-none lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:items-start xl:grid-cols-[minmax(0,480px)_minmax(0,1fr)]">
    <div className="grid min-w-0 gap-4">{side}</div>
    <div className="grid min-w-0 content-start gap-3 lg:-me-6 lg:-mb-6 lg:min-h-[calc(100dvh-9.5rem)] lg:rounded-tl-[22px] lg:bg-[color-mix(in_srgb,var(--foreground)_5%,var(--background))] lg:p-6"><div className="mx-auto grid w-full min-w-0 max-w-[700px] gap-3">{children}</div></div>
  </div>;
}

/** One row of the set-up card: its tile, name and what it holds now; a chevron only where a tap does something. */
export function SetupRow({ icon, tone, title, summary, onClick, problem }: { icon: LucideIcon; tone: "green" | "blue" | "violet"; title: string; summary: string; onClick?: () => void; problem?: boolean }) {
  const body = <><AppTile app={{ icon, tone }} className="size-[38px] rounded-[11px]" />
    <span className="min-w-0 flex-1 text-start"><span className="block truncate text-[15px] font-medium">{title}</span><span className={cn("block truncate text-[13px]", problem ? "text-warning" : "text-muted-foreground")}>{summary}</span></span>
    {onClick && <ChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground rtl:rotate-180" />}</>;
  const shape = "flex min-h-[62px] w-full items-center gap-3 py-2";
  return <li className={screenRow}>{onClick
    ? <button type="button" onClick={onClick} className={cn(shape, "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")}>{body}</button>
    : <div className={shape}>{body}</div>}</li>;
}

export type CountTile = { key: string; label: string; value: string; href?: string; current?: boolean };
/** The big counts; one with a filter behind it is a link. */
export function CountTiles({ items }: { items: CountTile[] }) {
  return <ul className="grid auto-cols-fr grid-flow-col gap-2 lg:gap-2.5" data-screen-counts="">{items.map((item) => {
    const inner = <><span className="block text-[22px] leading-tight font-bold tabular-nums">{item.value}</span><span className="block truncate text-xs text-muted-foreground">{item.label}</span></>;
    const shape = cn(screenCard, "flex min-h-[66px] flex-col items-center justify-center px-1 text-center", item.current && "border-foreground/40 bg-selected");
    return <li key={item.key} className="min-w-0">{item.href ? <Link href={item.href} aria-current={item.current ? "page" : undefined} className={cn(shape, "w-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")}>{inner}</Link> : <div className={shape}>{inner}</div>}</li>;
  })}</ul>;
}
