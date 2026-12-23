/** Derived from Shadcn UI Kit item empty-state11 (premium), registry retrieved 2026-12-06, approved 2026-12-06 (Courses and products) and again 2026-12-09 (event check-in offline screen). Shared since 9 Dec; local changes: docs/ui-sources.md. */
import type { ComponentProps, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Illustration } from "@/components/illustration/illustration";
import type { IllustrationName } from "@/components/illustration/illustrations";
import { cn } from "@/lib/utils";

/** Three cards, left to right; each shows an icon and a small coloured label in its corner. */
export type EmptyCard = { icon: LucideIcon; label: string; badge: string };
const placement = ["-rotate-12 translate-y-2", "z-10", "rotate-12 translate-y-2"] as const;

/**
 * The kit's faded grid with three tilted cards (or, with `illustration`, a picture from the shared illustration system in their place), a title,
 * an optional line and an optional action.
 */
export function CardsEmptyState({ cards, illustration, title, description, action, className, ...props }: (
  { cards: readonly [EmptyCard, EmptyCard, EmptyCard]; illustration?: undefined } | { cards?: undefined; illustration: IllustrationName }
) & { title: string; description?: string; action?: ReactNode } & Omit<ComponentProps<"section">, "title">) {
  return (
    <section className={cn("relative w-full overflow-hidden rounded-lg border px-4 py-12 max-lg:border-0", className)} {...props}>
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] mask-radial-from-10% mask-radial-to-70% bg-size-[40px_40px]" />
      <Empty className="relative p-0">
        {illustration ? <EmptyMedia className="mb-4"><Illustration name={illustration} /></EmptyMedia> : <EmptyMedia aria-hidden="true" className="mb-6 -space-x-3">
          {cards.map((card, index) => (
            <div
              key={card.label}
              className={cn(
                "bg-card flex size-20 items-center justify-center rounded-2xl border shadow-lg",
                placement[index],
              )}
            >
              <div className="relative">
                <card.icon
                  className="text-muted-foreground/50 size-10"
                  strokeWidth={1.5}
                />
                <Badge
                  className={cn(
                    "absolute -bottom-1 -left-2 h-5 rounded-sm px-1 text-xs font-semibold",
                    card.badge,
                  )}
                >
                  {card.label}
                </Badge>
              </div>
            </div>
          ))}
        </EmptyMedia>}
        <EmptyHeader>
          <EmptyTitle className="font-semibold">{title}</EmptyTitle>
          {description && <EmptyDescription>{description}</EmptyDescription>}
        </EmptyHeader>
        {action && <EmptyContent>{action}</EmptyContent>}
      </Empty>
    </section>
  );
}
