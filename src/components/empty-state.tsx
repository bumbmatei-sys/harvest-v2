/** Derived from Shadcn UI Kit item empty-state15 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 3). Visual reference only; local changes: docs/ui-sources.md. */
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { AppIcon } from "@/lib/phone-icons";
import { Illustration } from "@/components/illustration/illustration";
import type { IllustrationName } from "@/components/illustration/illustrations";

/**
 * Empty, no-match and nothing-here-yet states. Composes the Empty primitive: an icon, a title, an optional
 * description and at most one primary action (plus an optional secondary one). All text comes from the caller. With `illustration`, a picture from the
 * shared illustration system takes the icon's place (small in a compact state).
 *
 * The two forms (founder, 23 Dec 2026; an exception to the mockup's one look, he chose the drawings himself): a tool that is empty for the first time
 * shows a drawing, a title, at most one line and its button; nothing found by a search or filter, and an empty section inside a page, show the mockup's
 * 56px icon tile and a title, with no card. A tool without a drawing uses the tile. Both forms keep the same distances.
 */
export function EmptyState({ icon: Icon, illustration, drawing, title, description, action, secondary, size = "standard", headingLevel, solid = false, tile = false, className }: {
  icon?: LucideIcon | AppIcon; title: string; description?: string;
  /** A picture from the shared illustration system, shown instead of the icon. */
  illustration?: IllustrationName;
  /** A founder drawing of its own, shown instead of both. */
  drawing?: React.ReactNode;
  /** The one primary action (a button or link). Omit it when the viewer cannot act. */
  action?: React.ReactNode; secondary?: React.ReactNode;
  /** `compact` fits inside a card or tab; `standard` fills a page section. */
  size?: "compact" | "standard";
  /** Exposes the title as a heading of this level; leave unset when a heading would break the page outline. */
  headingLevel?: 1 | 2 | 3 | 4;
  /** Solid card surface instead of the default dashed outline, from 1024px; a phone draws no box around an empty page. */
  solid?: boolean;
  /** The coloured app tile at every width, as the phone draws it (the personal tools on a computer). */
  tile?: boolean;
  className?: string;
}) {
  const compact = size === "compact";
  return <Empty data-size={size} className={cn("border max-lg:border-0", /* A drawing stands on its own tile: no card and no dashed box around it, on a phone or a computer. */ illustration || drawing ? "border-0" : solid ? "border-solid bg-card max-lg:bg-transparent" : "border-dashed", /* Inside a card the card is the box: no second, dashed one on a computer. */ "[[data-slot=card]_&]:lg:border-0", compact ? "gap-4 p-5 md:p-5" : "min-h-[240px] p-6 md:p-12", "max-lg:gap-3 max-lg:px-5 max-lg:pt-10 max-lg:pb-8", className)}>
    <EmptyHeader>
      {drawing ? <EmptyMedia>{drawing}</EmptyMedia> : illustration ? <EmptyMedia><Illustration name={illustration} size={compact ? "sm" : "md"} /></EmptyMedia>
        : Icon && <EmptyMedia variant="icon" className={cn("max-lg:size-14 max-lg:rounded-[17px] max-lg:bg-[var(--hv-tile-blue)] max-lg:text-[var(--hv-tile-fg)] max-lg:[&_svg]:size-7", tile && "lg:size-14 lg:rounded-[17px] lg:bg-[var(--hv-tile-blue)] lg:text-[var(--hv-tile-fg)] lg:[&_svg:not([class*='size-'])]:size-7")}><Icon aria-hidden="true" /></EmptyMedia>}
      <EmptyTitle className={compact ? "text-sm font-semibold" : "text-base font-semibold"} {...(headingLevel ? { role: "heading", "aria-level": headingLevel } : {})}>{title}</EmptyTitle>
      {description && <EmptyDescription>{description}</EmptyDescription>}
    </EmptyHeader>
    {(action || secondary) && <EmptyContent data-density="comfortable" className={cn("flex-row flex-wrap justify-center gap-2 [&_[data-button]]:text-sm max-lg:[&_[data-button]]:h-11", /* On a phone the buttons are round; on an empty screen (not a small one inside a card) they are also stacked, each the full width. */ "max-lg:[&_[data-button]]:rounded-full", (illustration || drawing || !compact) && "max-lg:flex-col max-lg:items-stretch max-lg:[&_[data-button]]:w-full")}>{action}{secondary}</EmptyContent>}
  </Empty>;
}
