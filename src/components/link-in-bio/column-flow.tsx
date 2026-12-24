/** Harvest-owned: two columns that each flow on their own, without moving anything in the document. */
"use client";
import { useEffect, useRef, type ReactNode } from "react";

const gap = 16;

/**
 * The page's blocks in one or two columns, as the class says. With two, each block goes to the shorter column; a block marked `data-wide` spans both and
 * starts again from the longer one. Only the grid lines are set, so reading and keyboard order stay the page's own. Before the script runs, and in one
 * column, it is the plain grid.
 */
export function ColumnFlow({ className, children }: { className?: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = root.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    function place() {
      if (!node) return;
      const items = Array.from(node.children) as HTMLElement[];
      const two = getComputedStyle(node).gridTemplateColumns.split(" ").length === 2;
      node.style.gridAutoRows = two ? "1px" : "";
      node.style.rowGap = two ? "0px" : "";
      const ends = [0, 0];
      for (const item of items) {
        if (!two) { item.style.gridColumnStart = ""; item.style.gridRow = ""; continue; }
        const wide = item.hasAttribute("data-wide"), column = ends[1] < ends[0] ? 1 : 0;
        const start = wide ? Math.max(...ends) : ends[column], span = Math.ceil(item.offsetHeight) + gap;
        item.style.gridColumnStart = wide ? "" : String(column + 1);
        item.style.gridRow = `${start + 1} / span ${span}`;
        if (wide) ends[0] = ends[1] = start + span; else ends[column] = start + span;
      }
    }
    const sizes = new ResizeObserver(place);
    sizes.observe(node);
    for (const item of Array.from(node.children)) sizes.observe(item);
    const list = new MutationObserver(() => { for (const item of Array.from(node.children)) sizes.observe(item); place(); });
    list.observe(node, { childList: true });
    place();
    return () => { sizes.disconnect(); list.disconnect(); };
  }, []);
  return <div ref={root} className={className} data-bio-panel="">{children}</div>;
}
