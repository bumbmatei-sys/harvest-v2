"use client";
import Link from "next/link";
import type { AppIcon } from "@/lib/phone-icons";
import { cn } from "@/lib/utils";
import type { PhoneTone } from "@/lib/phone-apps";
import { AppTile } from "@/components/phone-nav/app-dock";

export type PhoneQuickCard = { id: string; label: string; sub?: string; count: number; href: string; icon: AppIcon; tone: PhoneTone };

/**
 * The row of count cards at the top of a phone screen (the founder's navigation reference, `quick()`): a small coloured tile with the count beside it, the
 * label and an optional second line. `hero` draws the first card on the hero gradient (Home); `columns` is the cards per row (Home four, Tasks two).
 * Each card is a link, so the page URL stays the state. Shared by the ministry Home body and the Tasks screen.
 */
export function PhoneQuickCards({ cards, columns = cards.length, hero = false, large = false, attribute = "data-phone-quick-card", className, ...props }: {
  cards: readonly PhoneQuickCard[]; columns?: number; hero?: boolean; /** The reference's two-column size (`.quick.two`, Tasks): wider padding and type, no border. */ large?: boolean; /** The data attribute each card carries its id on (Home keeps `data-home-quick-card`). */ attribute?: `data-${string}`; className?: string;
} & Omit<React.ComponentProps<"ul">, "children">) {
  return <ul {...props} className={cn("grid", large ? "gap-[9px]" : "gap-[7px]", className)} style={{ gridTemplateColumns: `repeat(${Math.max(columns, 1)}, minmax(0, 1fr))` }}>
    {cards.map((card, index) => {
      const first = hero && index === 0;
      return <li key={card.id} className="min-w-0">
        <Link href={card.href} prefetch={false} {...{ [attribute]: card.id }} className={cn("flex min-h-[88px] flex-col items-start gap-[5px] rounded-[14px] px-[9px] max-[389px]:px-1.5 pt-[11px] pb-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
          first ? "bg-[image:var(--hv-hero)] text-[var(--hv-tile-fg)]" : "bg-card text-card-foreground", large && "gap-[7px] border-0 p-3.5")}>
          <span className="mb-[5px] flex w-full items-center justify-between"><AppTile app={{ icon: card.icon, tone: card.tone }} className="size-6 rounded-[7px] [&>svg]:size-3.5" /><b className={cn("text-base font-[550]", large && "text-[19px]")}>{card.count}</b></span>
          <span className={cn("max-w-full truncate text-xs font-medium tracking-[-0.35px]", large && "text-sm")}>{card.label}</span>
          {card.sub && <span className={cn("max-w-full truncate text-xs", first ? "text-[var(--hv-tile-fg)]" : "text-muted-foreground")}>{card.sub}</span>}
        </Link>
      </li>;
    })}
  </ul>;
}
