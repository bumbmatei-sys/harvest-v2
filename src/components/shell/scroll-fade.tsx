"use client";
import * as React from "react";

const fade = 28;
/**
 * A menu that scrolls under a fixed header and footer (founder, 22 Dec 2026): a soft fade at the top and at the bottom edge, each only while there is
 * more that way; no visible scrollbar. The open entry is brought into view, and keyboard focus scrolls an entry fully past the fade.
 */
export function ScrollFade({ current, className, children }: { /** The open entry; a change scrolls it into view. */ current?: string; className?: string; children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [edges, setEdges] = React.useState({ start: false, end: false });
  React.useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const update = () => setEdges({ start: box.scrollTop > 1, end: box.scrollTop + box.clientHeight < box.scrollHeight - 1 });
    update();
    box.addEventListener("scroll", update, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(box);
    if (box.firstElementChild) observer?.observe(box.firstElementChild);
    return () => { box.removeEventListener("scroll", update); observer?.disconnect(); };
  }, []);
  React.useEffect(() => {
    const box = ref.current, open = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!box || !open) return;
    const area = box.getBoundingClientRect(), row = open.getBoundingClientRect();
    // It already shows with the list at the top: stay there, so the first entry is never cut under the header.
    if (row.bottom - area.top + box.scrollTop <= box.clientHeight) { box.scrollTop = 0; return; }
    // Below the open entry there is room for one more, so its name is never in the fade and the next entry shows.
    const below = Math.max(fade, row.height);
    if (row.top < area.top + fade) box.scrollTop -= area.top + fade - row.top;
    else if (row.bottom > area.bottom - below) box.scrollTop += row.bottom - (area.bottom - below);
  }, [current]);
  const mask = `linear-gradient(to bottom, ${edges.start ? "transparent" : "black"} 0, black ${fade}px, black calc(100% - ${fade}px), ${edges.end ? "transparent" : "black"} 100%)`;
  return <div ref={ref} data-scroll-fade="" data-fade-start={edges.start || undefined} data-fade-end={edges.end || undefined} style={{ maskImage: mask, WebkitMaskImage: mask }}
    className={`min-h-0 flex-1 overflow-y-auto scroll-py-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className ?? ""}`}>{children}</div>;
}
