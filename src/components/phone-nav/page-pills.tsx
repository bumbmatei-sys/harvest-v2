/** Derived from Shadcn UI Kit item scroll-shadow11 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { LucideIcon } from "lucide-react";
import { sectionAccent, sectionAccentClasses, type PhoneSection } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { NavIcon } from "./nav-icon";

const fade = 24;
/** The open section's pages as a sideways-scrolling chip row; an edge fades only while there is more to scroll on that side. */
export function PhonePagePills({ section }: { section: PhoneSection }) {
  const t = useTranslations("ComponentsAppShell");
  return <PillRow id={section.id} label={t("phonePages")} items={section.items.map((item) => ({ ...item, label: t(item.label) }))} />;
}

/** A pill is a link (`href`), or an in-page button (`onSelect`, an editor's steps on a phone); `active` marks the open page or step. */
export type PillRowItem = { id: string; label: string; icon: LucideIcon; active: boolean } & ({ href: string; onSelect?: never } | { href?: never; onSelect: () => void });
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
  // The prototype's dock pill (.hv-secondary in .hv-section-dock): 44px tall with a 1px control border (drawn inset so the row's overflow does not clip
  // the tap areas) and the dock shadow; 34px buttons (6px 10px, 12px medium, radius 24px, 15px icons at stroke 1.7) 3px apart, the open one on the
  // control selection fill with a 1px inset ring. Each button keeps a 44px tap area through an invisible ::after. Under 370px: 6px 8px.
  return <nav aria-label={label} className={cn("h-11 min-w-0 rounded-[28px] bg-control shadow-soft-ring", className)}>
    <ul ref={ref} data-phone-pages={dock ? "" : undefined} style={{ maskImage: mask, WebkitMaskImage: mask }} className="flex h-11 items-center gap-[3px] overflow-x-auto px-[5px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {items.map(({ id: key, href, onSelect, label: text, icon: Icon, active }, index) => {
        const look = cn("relative inline-flex h-[34px] items-center gap-1.5 whitespace-nowrap rounded-[24px] px-2.5 py-1.5 text-xs font-medium outline-none transition-colors after:absolute after:inset-x-0 after:-inset-y-[5px] after:content-[''] focus-visible:ring-[3px] focus-visible:ring-ring/50 max-[369.98px]:px-2",
            active ? "bg-control-selected text-control-foreground shadow-[inset_0_0_0_1px_var(--control-ring)]" : "text-control-muted hover:text-control-foreground");
        const inner = <><NavIcon icon={Icon} active={active} aria-hidden="true" strokeWidth={1.7} className={cn("size-[15px]", sectionAccentClasses[sectionAccent(index)].icon)} />{text}</>;
        return <li key={key} className="shrink-0">
          {href !== undefined
            ? <Link href={href} scroll={scroll} prefetch={false} aria-current={active ? "page" : undefined} data-phone-page-button="" className={look}>{inner}</Link>
            : <button type="button" onClick={onSelect} aria-current={active ? "step" : undefined} data-phone-page-button="" className={look}>{inner}</button>}
        </li>;
      })}
    </ul>
  </nav>;
}
