/** Derived from Shadcn UI Kit item dashboards-block9 (premium), registry retrieved 2026-12-04, approved 2026-12-01 (Studio Admin audit). Kit code; local changes: docs/ui-sources.md. */
import { type ReactNode } from "react";

import { cn } from "@/lib/utils";

/** A block of the Home page. `on`: where it shows (the phone blocks follow the founder's prototype; the desktop ones the kit dashboard). */
export type HomeBlock = { id: string; label?: string; labelledBy?: string; on: "both" | "phone" | "desktop"; span?: 1 | 2 | 3; /** Overrides the desktop place. */ order?: string; className?: string; /** From 1280: the left (charts) or right (lists) column; each column packs its own cards. */ column?: "main" | "side"; node: ReactNode };

/** Desktop order of each block (the kit's KPI row, then wide charts beside narrow lists); phone order is the order given. */
const desktopOrder: Record<string, string> = {
  "home-body": "lg:order-1", communities: "lg:order-1", kpis: "lg:order-2", people: "lg:order-3", tasks: "lg:order-4", giving: "lg:order-5", events: "lg:order-6",
  community: "lg:order-7", notifications: "lg:order-8", recent: "lg:order-9", empty: "lg:order-10",
};
const spans = { 1: "lg:col-span-1", 2: "lg:col-span-2", 3: "lg:col-span-3" } as const;

/**
 * The ministry Home page frame. Phones keep the prototype's single column (Harvest Mobile M3). From 1024px it becomes the kit's CRM dashboard: the
 * title, the communities row and the KPI row across the page, then a three-column grid where each chart takes two columns beside a list card.
 * Desktop-only blocks come after the phone ones in the page so the phone spacing rules see the same first block; CSS order places them on desktop.
 * No description line, date range picker or export button (the figures carry their own periods).
 */
export function HomeDashboard({ title, action, blocks }: { title: string; /** On the title's line, at the end (desktop). */ action?: ReactNode; blocks: readonly HomeBlock[] }) {
  const ordered = [...blocks.filter((block) => block.on !== "desktop"), ...blocks.filter((block) => block.on === "desktop")];
  const columns = ordered.some((block) => block.column === "main") && ordered.some((block) => block.column === "side");
  const first = ordered.find((block) => block.column);
  const section = (block: HomeBlock) => (
        <section
          key={block.id}
          data-home-block={block.id}
          aria-label={block.label}
          aria-labelledby={block.labelledBy}
          // Cards sharing a row are the same height: the card (or what stands under a heading) takes what the row leaves.
          className={cn("min-w-0 lg:flex lg:flex-col lg:[&>[data-slot=card]]:flex-1", block.order ?? desktopOrder[block.id], spans[block.span ?? 3], block.on === "phone" && "lg:hidden", block.on === "desktop" && "max-lg:hidden", block.className)}
        >
          {block.node}
        </section>
  );
  return (
    <div data-ministry-home className="lg:[&_[data-slot=card-title]]:text-base lg:[&_[data-slot=card-title]]:font-semibold lg:[&_section>div:first-child>a]:text-sm lg:[&_section>div:first-child>a]:font-medium lg:[&_section>div:first-child>a>svg]:hidden flex flex-col [&>section]:mt-[18px] [&>section:first-of-type]:mt-0.5 lg:grid lg:grid-flow-dense lg:grid-cols-3 lg:items-start lg:gap-4 lg:[&>section]:mt-0">
      <div className="flex items-center justify-between gap-4 lg:col-span-3">
        <h1 className="text-page-title mb-4 font-semibold tracking-tight max-lg:sr-only lg:mb-0">{title}</h1>
        {action}
      </div>
      {ordered.map((block) => {
        if (!columns || !block.column) return section(block);
        if (block !== first) return null;
        // Two columns that do not share row heights, so a short list never leaves a gap under it. Below 1280 the wrappers take no part in the
        // layout (`contents`) and the blocks stand one under another in their own order.
        return <div key="columns" data-home-columns="" className="contents xl:order-3 xl:col-span-3 xl:flex xl:items-start xl:gap-4">
          {(["main", "side"] as const).map((column) => <div key={column} data-home-column={column} className={cn("contents xl:flex xl:min-w-0 xl:flex-col xl:gap-4", column === "main" ? "xl:flex-[2]" : "xl:flex-1")}>
            {ordered.filter((item) => item.column === column).map(section)}
          </div>)}
        </div>;
      })}
    </div>
  );
}
