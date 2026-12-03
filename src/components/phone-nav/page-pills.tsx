/** Derived from Shadcn UI Kit item scroll-shadow11 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { sectionAccent, sectionAccentClasses, type PhoneSection } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const fade = 24;
/** The open section's pages as a sideways-scrolling chip row; an edge fades only while there is more to scroll on that side. */
export function PhonePagePills({ section }: { section: PhoneSection }) {
  const t = useTranslations("ComponentsAppShell");
  const ref = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const current = section.items.find((item) => item.active)?.id;
  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    const update = () => setEdges({ start: list.scrollLeft > 1, end: list.scrollLeft + list.clientWidth < list.scrollWidth - 1 });
    update();
    list.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(list);
    return () => { list.removeEventListener("scroll", update); observer.disconnect(); };
  }, [section.id]);
  // The current page's chip scrolls into view whenever the page changes, so a long row never hides where you are.
  useEffect(() => { ref.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [section.id, current]);
  const mask = `linear-gradient(to right, ${edges.start ? "transparent" : "black"} 0, black ${fade}px, black calc(100% - ${fade}px), ${edges.end ? "transparent" : "black"} 100%)`;
  return <nav aria-label={t("phonePages")} className="min-w-0 flex-1 rounded-full border bg-card/95 px-1 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-card/80">
    <ul ref={ref} data-phone-pages style={{ maskImage: mask, WebkitMaskImage: mask }} className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {section.items.map(({ id, href, label, icon: Icon, active }, index) => <li key={id} className="shrink-0">
        <Link href={href} aria-current={active ? "page" : undefined}
          className="group inline-flex h-11 items-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          {/* Compact 34px pill like the prototype; the link itself stays a 44px tap area. */}
          <span className={cn("inline-flex h-8.5 items-center gap-1.5 rounded-full px-2.5 text-xs transition-colors",
            active ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground group-hover:bg-muted group-hover:text-foreground")}>
            <Icon aria-hidden="true" className={cn("size-3.5", sectionAccentClasses[sectionAccent(index)].icon)} />{t(label)}
          </span>
        </Link>
      </li>)}
    </ul>
  </nav>;
}
