/** Derived from Shadcn UI Kit item scroll-shadow11 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1): the sideways row with soft edges. The chips are the shared FilterChip (founder, 22 Dec 2026). Local changes: docs/ui-sources.md. */
"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { LucideIcon } from "lucide-react";
import type { PhoneSection } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { FilterChip } from "@/components/discover/discover-chips";
import { GlassSelection } from "@/components/ui/glass-selection";

const fade = 24;
/** The open section's pages as a sideways-scrolling chip row; an edge fades only while there is more to scroll on that side. */
export function PhonePagePills({ section }: { section: PhoneSection }) {
  const t = useTranslations("ComponentsAppShell");
  return <PillRow id={section.id} label={t("phonePages")} items={section.items.map((item) => ({ ...item, label: t(item.label) }))} />;
}

/** A pill is a link (`href`), or an in-page button (`onSelect`, an editor's steps on a phone); `active` marks the open page or step. */
export type PillRowItem = { id: string; label: string; icon?: LucideIcon; active: boolean } & ({ href: string; onSelect?: never } | { href?: never; onSelect: () => void });
/**
 * The page pill row itself, for any list of links with already translated labels (the phone page pills above, the Discover type pills, the lesson views). `id` names the
 * set, so the current pill scrolls into view when the set or the current pill changes.
 */
export function PillRow({ id, label, items, className, scroll, dock = true }: { id: string; label: string; items: readonly PillRowItem[]; className?: string;
  /** false: not the phone dock's page row (no `data-phone-pages` marker), for a row drawn inside a page's own content. */ dock?: boolean;
  /** false keeps the page where it is when a pill is chosen (in-page views such as the lesson tabs). */ scroll?: boolean }) {
  const ref = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const current = items.find((item) => item.active)?.id;
  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    const update = () => setEdges({ start: list.scrollLeft > 1, end: list.scrollLeft + list.clientWidth < list.scrollWidth - 1 });
    update();
    list.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(list);
    return () => { list.removeEventListener("scroll", update); observer.disconnect(); };
  }, [id]);
  // The current page's chip scrolls into view whenever the page changes, so a long row never hides where you are. Only the row itself moves, sideways:
  // scrollIntoView would also scroll the page to bring the row on screen, which pulls a reader back up when the row sits inside the page's own content.
  useEffect(() => {
    const list = ref.current, chip = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !chip) return;
    const row = list.getBoundingClientRect(), box = chip.getBoundingClientRect();
    if (box.left < row.left) list.scrollLeft -= row.left - box.left;
    else if (box.right > row.right) list.scrollLeft += box.right - row.right;
  }, [id, current]);
  const mask = `linear-gradient(to right, ${edges.start ? "transparent" : "black"} 0, black ${fade}px, black calc(100% - ${fade}px), ${edges.end ? "transparent" : "black"} 100%)`;
  // Separate chips in a row, no box around them (founder, 22 Dec 2026). The compact density region gives each a 32px pill inside a 44px tap area below lg.
  return <nav aria-label={label} data-density="compact" className={cn("min-w-0", className)}>
    <ul ref={ref} data-phone-pages={dock ? "" : undefined} style={{ maskImage: mask, WebkitMaskImage: mask }} className="-mx-[3px] relative flex min-h-11 items-center gap-1 overflow-x-auto px-[3px] py-[3px] [scrollbar-width:none] lg:gap-1.5 [&::-webkit-scrollbar]:hidden">
      <GlassSelection as="li" className="bg-foreground/10" />
      {items.map(({ id: key, href, onSelect, label: text, active }) => <li key={key} className="shrink-0">
        {href !== undefined
          ? <FilterChip chip={{ label: text, active, href }} scroll={scroll} data-phone-page-button="" />
          : <FilterChip chip={{ label: text, active, onSelect }} current="step" data-phone-page-button="" />}
      </li>)}
    </ul>
  </nav>;
}
