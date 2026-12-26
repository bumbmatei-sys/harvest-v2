import { builderMainButton } from "@/components/builder/builder-phone";
import { cn } from "@/lib/utils";

/** The pieces the New project page and its drawers share (drawings docs/design/reference/new-project). */
export const drawerCard = "overflow-hidden rounded-2xl border border-transparent bg-card shadow-soft dark:border-border";
/** A line between rows that starts after the tile and stops short of the card's edge. */
export const insetLine = "relative not-first:before:absolute not-first:before:start-[4.25rem] not-first:before:end-4 not-first:before:top-0 not-first:before:h-px not-first:before:bg-border not-first:before:content-['']";
export const drawerHeading = "px-1 text-sm font-semibold";
/** The blue round main button of the page and its drawers, full size in every density (`data-round`). */
export const projectButton = cn(builderMainButton, "h-[50px] bg-[var(--hv-blue)] text-[var(--hv-tile-fg)] hover:bg-[var(--hv-blue)] hover:brightness-95");
