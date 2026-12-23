/** Harvest-owned, from the approved public-page drawings: a card of rows (links, times, places, files, dates, short articles). No kit code of its own. */
import type { ReactNode } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import { CardAction, CardPicture, CardTitle, wholeLink, type CardLink } from "@/components/cards/card-parts";
import { Card } from "@/components/ui/card";
import type { PhoneTone } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";

/** The card that holds rows: its children are `CardRow`s. */
export function CardRows({ children, className }: { children: ReactNode; className?: string }) {
  return <Card className={cn("gap-0 border-0 py-0", className)}><ul className="divide-y px-4">{children}</ul></Card>;
}

/** What a row starts with: a coloured icon, a date, or a small picture. */
export function RowIcon({ icon, tone }: { icon: LucideIcon; tone: PhoneTone }) {
  return <AppTile app={{ icon, tone }} className="size-9 rounded-[10px]" />;
}
export function RowDate({ month, day }: { month: string; day: string }) {
  return <span className="grid size-12 shrink-0 place-content-center rounded-xl bg-muted text-center leading-none">
    <span className="text-xs font-semibold uppercase text-muted-foreground">{month}</span><span className="mt-0.5 text-lg font-bold">{day}</span></span>;
}
export function RowPicture({ picture, seed }: { picture?: string | null; seed: string }) {
  return <CardPicture picture={picture} seed={seed} className="h-16 w-22 shrink-0 rounded-xl" />;
}

/**
 * One row: a lead (`RowIcon`, `RowDate`, `RowPicture` or nothing), a title of up to two lines, one line under it, and either a chevron (it goes
 * somewhere) or the row's own `action`. A row that only goes somewhere is one link from edge to edge; with a button of its own, the link is the title,
 * stretched over the row, and the button stays apart. `extra` props (data attributes) land on the list item.
 */
export function CardRow({ lead, title, line, link, action, level, extra }: { lead?: ReactNode; title: ReactNode; line?: ReactNode; link?: CardLink; action?: ReactNode; level?: 2 | 3; extra?: { [key: `data-${string}`]: string | undefined } }) {
  const whole = link && !action, row = "flex min-h-14 items-center gap-3 py-3";
  const body = <>
    {lead}
    <div className="min-w-0 flex-1">
      <CardTitle link={whole ? undefined : link} level={level}>{title}</CardTitle>
      {line && <p className="truncate text-sm text-muted-foreground">{line}</p>}
    </div>
    {action ? <CardAction>{action}</CardAction> : link && <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />}
  </>;
  return <li {...extra} className={cn("relative", !whole && row)}>
    {whole ? <a {...link} className={cn(row, wholeLink)}>{body}</a> : body}
  </li>;
}
