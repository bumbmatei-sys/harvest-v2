/** Derived from Shadcn UI Kit item product-list3 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (public catalog screens). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { LayoutGrid, List } from "lucide-react";
import { discoverSorts } from "@/lib/discover-taxonomy";
import type { DiscoverFilters } from "@/lib/discover-ui";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { chipLook, chipLookOn } from "@/components/ui/chip-look";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/**
 * The catalog pages' sort select ("Sort by") and the list or grid switch, above the desktop results (kit item product-list3's header row: a small select
 * and a two-button group, the pressed one on the muted fill). The sort is the page URL's (a navigation); the view is only the screen's, so it is not in the link.
 */
export function CatalogViewBar({ sort, onSort, view, onView }: { sort: DiscoverFilters["sort"]; onSort: (sort: DiscoverFilters["sort"]) => void; view: "grid" | "list"; onView: (view: "grid" | "list") => void }) {
  const t = useTranslations("DiscoverScreens");
  return <div className="flex flex-wrap items-center justify-between gap-4" data-catalog-bar="">
    <div className="flex items-center gap-2">
      <span className="text-sm text-muted-foreground" aria-hidden="true">{t("sortLabel")}</span>
      <Select value={sort} onValueChange={(value) => onSort(value as DiscoverFilters["sort"])}>
        <SelectTrigger size="sm" className="shadow-soft!" aria-label={t("sortLabel")} data-catalog-sort="">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {discoverSorts.map((key) => <SelectItem key={key} value={key}>{t(`sorts.${key}`)}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
    <ViewToggle view={view} onView={onView} label={t("catalog.viewLabel")} listLabel={t("catalog.listView")} gridLabel={t("catalog.gridView")} />
  </div>;
}

/** The list or grid switch of product-list3 on its own (two round buttons, the chosen one with the chip's grey fill); the Files screen uses it on phones. */
export function ViewToggle({ view, onView, label, listLabel, gridLabel, className, buttonClassName }: {
  view: "grid" | "list"; onView: (view: "grid" | "list") => void; label: string; listLabel: string; gridLabel: string; className?: string; buttonClassName?: string;
}) {
  return <div role="group" aria-label={label} className={cn("flex gap-1.5", className)}>
      <Button type="button" size="icon" variant="outline" className={cn(chipLook, view === "list" && chipLookOn, buttonClassName)} aria-pressed={view === "list"} aria-label={listLabel} onClick={() => onView("list")}>
        <List aria-hidden="true" />
      </Button>
      <Button type="button" size="icon" variant="outline" className={cn(chipLook, view === "grid" && chipLookOn, buttonClassName)} aria-pressed={view === "grid"} aria-label={gridLabel} onClick={() => onView("grid")}>
        <LayoutGrid aria-hidden="true" />
      </Button>
    </div>;
}
