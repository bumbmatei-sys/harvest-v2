/** Harvest-owned composition of approved parts, no new kit code: ui/card, the `Item` rows and AccentIcon tiles (rows of a tile, a title, what it holds and a chevron). */
"use client";
import Link from "next/link";
import { useId } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { AccentIcon } from "@/components/accent-icon";
import { Card } from "@/components/ui/card";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import type { Accent } from "@/lib/theme-registry";

/** A row opens a page (`href`), a download (`download`), or does something (`onSelect`); with none of them it only shows its value. */
export type LinkRow = { id: string; title: string; value?: string; icon: LucideIcon; accent: Accent; href?: string; download?: string; onSelect?: () => void; /** An action done at once (Copy link): no arrow. */ done?: boolean };

export function LinkRows({ label, rows, heading = false }: { label: string; rows: LinkRow[]; /** Show the label as the card's heading. */ heading?: boolean }) {
  const id = useId();
  const row = "min-h-14 w-full flex-nowrap rounded-none border-0 px-3 py-2 text-start";
  return <section aria-labelledby={heading ? id : undefined} className="w-full space-y-2">
    {heading && <h2 id={id} className="px-1 text-xs font-medium text-muted-foreground">{label}</h2>}
    <Card className="gap-0 overflow-hidden py-0">
      <ItemGroup aria-label={label} className="gap-0 divide-y">
        {rows.map((item) => {
          const inner = <>
            <ItemMedia><AccentIcon icon={item.icon} accent={item.accent} size="sm" /></ItemMedia>
            <ItemContent className="min-w-0 gap-0.5"><ItemTitle className="max-w-full">{item.title}</ItemTitle>
              {item.value && <ItemDescription className="line-clamp-2 break-words text-xs">{item.value}</ItemDescription>}</ItemContent>
            {(item.href || item.onSelect) && !item.done && <ItemActions><ChevronRight className="size-4 text-muted-foreground rtl:rotate-180" aria-hidden="true" /></ItemActions>}
          </>;
          return <div key={item.id} role="listitem" data-link-action={item.id}>
            {item.download ? <Item size="sm" className={`${row} hover:bg-muted/60`} asChild><a href={item.download} download>{inner}</a></Item>
              : item.href ? <Item size="sm" className={`${row} hover:bg-muted/60`} asChild><Link href={item.href}>{inner}</Link></Item>
              : item.onSelect ? <Item size="sm" className={`${row} hover:bg-muted/60`} asChild><button type="button" onClick={item.onSelect}>{inner}</button></Item>
              : <Item size="sm" className={row}>{inner}</Item>}
          </div>;
        })}
      </ItemGroup>
    </Card>
  </section>;
}
