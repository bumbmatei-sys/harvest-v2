/** Harvest-owned, from the approved public-page drawings (docs/design/reference/public-page): the parts every card shares. No kit code of its own. */
import type { ComponentProps, ReactNode } from "react";
import { CalmCover } from "@/components/cards/calm-cover";
import { cn } from "@/lib/utils";

/** Where a card goes. Anything an anchor takes, so a preview can pass `tabIndex={-1}` and stop the click, and a page can count it. */
export type CardLink = Omit<ComponentProps<"a">, "href" | "children" | "className"> & { href: string };

/** A link that is the whole card or row. */
export const wholeLink = "outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50";

/**
 * The card's one link, on its title: it stretches over the whole card (the card is `relative`), so there is one thing to tap and one name read aloud.
 * A button of the card's own goes in `CardAction`, above it.
 */
export function CardTitle({ link, children, level = 3, className }: { link?: CardLink; children: ReactNode; level?: 2 | 3; className?: string }) {
  const Heading = `h${level}` as const;
  return <Heading className={cn("line-clamp-2 break-words text-base leading-snug font-semibold", className)}>
    {link ? <a {...link} className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50 focus-visible:after:ring-inset">{children}</a> : children}
  </Heading>;
}

/** The record's own picture, or the calm landscape that stands for it. Decorative: the card names it in text. */
export function CardPicture({ picture, seed, className }: { picture?: string | null; seed: string; className?: string }) {
  return <div className={cn("relative overflow-hidden bg-muted", className)}>
    {picture
      // eslint-disable-next-line @next/next/no-img-element -- a same-origin file route: no remote image and no optimizer
      ? <img src={picture} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
      : <CalmCover seed={seed} />}
  </div>;
}

/** A card's own button or badge, clickable above the stretched link. */
export function CardAction({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("relative z-10 flex shrink-0 items-center", className)}>{children}</div>;
}
