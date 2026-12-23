/** Derived from Shadcn UI Kit item list-block13 (premium), registry retrieved 2026-11-27, approved 2026-11-27. Visual reference only (the kit's Item rows: a bordered icon tile, a title, a badge with a muted line, trailing actions), as one card of divided rows for phone lists; local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { cn } from "@/lib/utils";

export type PhoneItem = {
  id: string; icon: React.ReactNode; title: string;
  /** The row opens a page (a link) or a full-screen detail (a button); the whole row is the tap target either way. */
  href?: string; onOpen?: () => void; openLabel?: string;
  badge?: React.ReactNode; meta?: React.ReactNode; actions?: React.ReactNode; data?: Record<`data-${string}`, string>;
  /** The icon draws its own tile (the Files entry icon), so the row adds none. */
  bareIcon?: boolean;
};

/**
 * The phone list rows of a section list (founder's prototype cards: icon, name, status, a muted "fields · responses" line, trailing star or menu).
 * One card with hairline dividers; each row is at least 64px, its title stretched over the row so the whole row opens it, and the trailing actions
 * stay separate 44px targets above that stretch.
 */
export function PhoneItemList({ label, items, flat = false, className }: { label: string; items: readonly PhoneItem[]; /** Inside another card: no card of its own (nested cards stay flat). */ flat?: boolean; className?: string }) {
  return <ul aria-label={label} data-phone-rows="" className={cn("divide-y overflow-hidden", flat ? "" : "rounded-xl border bg-card shadow-soft", className)}>
    {items.map((item) => {
      const stretch = "outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-[inherit] focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50";
      const title = item.href ? <Link href={item.href} className={cn("min-w-0 truncate", stretch)} aria-label={item.openLabel}><span className="truncate">{item.title}</span></Link>
        : item.onOpen ? <button type="button" onClick={item.onOpen} className={cn("min-w-0 truncate text-start", stretch)} aria-label={item.openLabel}><span className="truncate">{item.title}</span></button>
        : <span className="min-w-0 truncate">{item.title}</span>;
      return <li key={item.id} {...item.data}>
        <Item size="sm" className="relative min-h-16 rounded-none border-0 px-3.5 py-2.5 hover:bg-accent/40">
          {item.bareIcon ? <ItemMedia className="size-10">{item.icon}</ItemMedia> : <ItemMedia className="bg-muted text-muted-foreground size-10 rounded-md border [&_svg]:size-[18px]">{item.icon}</ItemMedia>}
          <ItemContent className="min-w-0 gap-0.5">
            <ItemTitle className="w-full min-w-0 flex-nowrap gap-2 font-medium">{title}</ItemTitle>
            {/* The status sits on the muted line, so a long name keeps the full row width (prototype: name, then status and counts). */}
            {(item.badge || item.meta) && <ItemDescription className="line-clamp-none flex! min-w-0 items-center gap-2 text-xs">
              {item.badge && <span className="shrink-0">{item.badge}</span>}{item.meta && <span className="min-w-0 truncate">{item.meta}</span>}</ItemDescription>}
          </ItemContent>
          {item.actions && <ItemActions className="relative z-10 gap-0.5">{item.actions}</ItemActions>}
        </Item>
      </li>;
    })}
  </ul>;
}
