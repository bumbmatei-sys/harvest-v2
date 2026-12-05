/** Derived from Shadcn UI Kit item tabs10 (free), registry retrieved 2026-12-05, approved 2026-12-05 (public catalog screens). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { CreatorTab } from "@/lib/creator-page";

/**
 * The creator page's type tabs with a count on each (kit item tabs10: a badge over the label, the open tab on the muted fill). Every tab is a link, so the page
 * address holds the open tab and a reload or the back button gives the same list; the open tab's panel is the listings passed as children. Desktop only: a
 * phone uses the pill row (PillRow), so this list is hidden below 1024px while the panel stays.
 */
export function CreatorTabs({ tabs, active, label, children }: { tabs: readonly CreatorTab[]; active: CreatorTab["id"]; label: string; children: React.ReactNode }) {
  const t = useTranslations("Creator");
  return <div className="flex flex-col gap-4">
    {tabs.length > 2 && <nav aria-label={label} className="hidden w-full max-w-md gap-1 rounded-lg bg-muted/40 p-1 lg:flex">
      {tabs.map((tab) => <Link key={tab.id} href={tab.href} prefetch={false} scroll={false} aria-current={tab.id === active ? "page" : undefined} data-state={tab.id === active ? "active" : "inactive"}
        className="group flex flex-1 flex-col items-center rounded-md p-3 text-xs font-medium transition-colors hover:text-foreground data-[state=active]:bg-muted">
        <Badge className="mb-1.5 min-w-5 px-1 transition-opacity group-data-[state=inactive]:opacity-50" aria-hidden="true">{tab.count}</Badge>
        {t(`tabs.${tab.id}`)}<span className="sr-only"> {t("tabCount", { count: tab.count })}</span>
      </Link>)}
    </nav>}
    <div>{children}</div>
  </div>;
}
