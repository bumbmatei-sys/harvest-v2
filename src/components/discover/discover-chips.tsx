/** Derived from Shadcn UI Kit item product-list5 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Discover redesign, PR #338). Local changes: docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { chipLook, chipLookOn } from "@/components/ui/chip-look";
import { GlassSelection } from "@/components/ui/glass-selection";
import { withoutHarvestMarks } from "@/lib/back-layers";
import { cn } from "@/lib/utils";

export type Chip = { id: string; label: string; active: boolean; /** A thin line before this chip: a second kind of choice in the same row. */ divider?: boolean; count?: number; href?: string; /** A link chip whose screen already holds every view: once the page is ready it only changes the address (at once, also offline). */ local?: boolean; onSelect?: () => void; /** A chip that stands for something switched on, where a tap switches it off again. */ removable?: boolean; /** A chip that opens something (a filter panel): every tap opens it, also while it looks chosen. */ opener?: boolean; testId?: string; /** Classes for this one chip (one that is shown from a certain width only). */ className?: string; /** A small icon before the label (the People Starred chip's star). */ icon?: React.ComponentType<{ "aria-hidden"?: boolean; className?: string }> };

/**
 * A labelled row of filter chips (type, category or price). Chips with an `href` are links (the page URL is the state); the others are toggle buttons. The row scrolls
 * sideways on a phone and wraps from 1024px.
 */
export function ChipRow({ label, chips, className, labelHidden = false, fadeEnd = false, end }: { label: string; chips: Chip[]; className?: string; /** A control that is not a plain chip (the Notes folder menu), drawn last in the row. */ end?: React.ReactNode; /** Name the row for screen readers only (the CRM phone list). */ labelHidden?: boolean;
  /** A 24px soft fade on the right edge while the row can scroll further (the CRM phone list, where the count follows the chips). */ fadeEnd?: boolean }) {
  const ref = useRef<HTMLElement>(null), [more, setMore] = useState(false);
  useEffect(() => {
    const row = ref.current;
    if (!fadeEnd || !row) return;
    const update = () => setMore(row.scrollLeft + row.clientWidth < row.scrollWidth - 1);
    update();
    row.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(row);
    return () => { row.removeEventListener("scroll", update); observer.disconnect(); };
  }, [fadeEnd, chips.length]);
  // Choosing a chip scrolls the row only as far as the open chip needs, never past the row's start (the browser's own focus scroll can push the first chips out of view).
  const activeId = chips.find((chip) => chip.active)?.id;
  useEffect(() => {
    const row = ref.current, open = row?.querySelector<HTMLElement>('[aria-pressed="true"], [aria-current="page"]');
    if (!row || !open) return;
    const frame = requestAnimationFrame(() => {
      const edge = row.getBoundingClientRect(), chip = open.getBoundingClientRect();
      // Where the open chip fits in the row without scrolling, the row stays at its start (a reload or a deep link never hides the first chips).
      const contentRight = chip.right - edge.left + row.scrollLeft;
      if (contentRight <= row.clientWidth - 12) row.scrollLeft = 0;
      else if (chip.right > edge.right - 12) row.scrollLeft += chip.right - (edge.right - 12);
      else if (chip.left < edge.left + 12) row.scrollLeft = Math.max(0, row.scrollLeft - (edge.left + 12 - chip.left));
    });
    return () => cancelAnimationFrame(frame);
  }, [activeId]);
  return (
    <nav
      ref={ref}
      style={fadeEnd && more ? { maskImage: "linear-gradient(to right, currentcolor calc(100% - 24px), transparent)", WebkitMaskImage: "linear-gradient(to right, currentcolor calc(100% - 24px), transparent)" } : undefined}
      className={cn("relative -mx-4 flex items-center gap-1 overflow-x-auto lg:gap-1.5 px-4 py-[3px] [scrollbar-width:none] lg:-mx-[3px] lg:flex-wrap lg:px-[3px] [&::-webkit-scrollbar]:hidden", className)}
      aria-label={label}
    >
      {!labelHidden && <span aria-hidden="true" className="text-muted-foreground me-1 shrink-0 text-xs">{label}</span>}
      <GlassSelection className="bg-foreground/10" />
      {chips.map((chip) => <Fragment key={chip.id}>{chip.divider && <span aria-hidden="true" data-chip-divider="" className="bg-border mx-1 h-5 w-px shrink-0" />}<FilterChip chip={chip} /></Fragment>)}
      {end}
    </nav>
  );
}

/** What a tap on a button chip does: the chosen chip of a choice does nothing again (tabs never did), unless the tap switches it off. */
export const chipTap = (chip: Pick<Chip, "active" | "onSelect" | "removable" | "opener">) => (chip.active && !chip.removable && !chip.opener ? undefined : chip.onSelect);

/** The chip's classes, for a control in a chip row that is not a plain chip (a chip with its own drop list). */
export const chipClass = (active: boolean, className?: string) => cn("shrink-0", chipLook, "[[data-unified-phone]_&]:max-lg:border-[var(--hv-line)]", active && chipLookOn, className);

/**
 * One filter chip, the look every chip row shares (ChipRow here, and PillRow's page and step rows): separate pills with a hairline border, a soft grey
 * fill on the open one. A chip with an `href` is a link, else a button. `current` says what an open button is (`step`); without it the button is a toggle.
 */
export function FilterChip({ chip, current, scroll, className, ...props }: { chip: Omit<Chip, "id">; current?: "step"; /** false keeps the page where it is when a link chip is chosen. */ scroll?: boolean; className?: string } & { "data-phone-page-button"?: string }) {
  const look = chipClass(chip.active, cn(chip.className, className));
  const inner = <>{chip.icon && <chip.icon aria-hidden className="size-[15px]" />}{chip.label}
    {chip.count !== undefined && <span className={cn("text-xs", !chip.active && "text-muted-foreground")}>{chip.count}</span>}</>;
  return chip.href
    ? <Button variant={chip.active ? "secondary" : "outline"} size="responsive" data-chip="" data-testid={chip.testId} className={look} asChild {...props}>
      <Link href={chip.href} scroll={scroll} prefetch={false} aria-current={chip.active ? "page" : undefined} onClick={chip.local ? (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        if (!chip.active) window.history.pushState(withoutHarvestMarks(window.history.state), "", chip.href);
      } : undefined}>{inner}</Link>
    </Button>
    : <Button type="button" variant={chip.active ? "secondary" : "outline"} size="responsive" aria-pressed={current || chip.opener ? undefined : chip.active} aria-haspopup={chip.opener ? "dialog" : undefined} aria-current={current && chip.active ? current : undefined}
      onClick={chipTap(chip)} data-chip="" data-testid={chip.testId} className={look} {...props}>{inner}</Button>;
}
