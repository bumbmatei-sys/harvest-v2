/** Harvest-owned: the chips and filter entries every ministry tool list shares (founder's navigation reference: All, Recent, Favorites). No markup of its own. */
"use client";
import { useTranslations } from "next-intl";
import { ListFilter, X } from "lucide-react";
import type { Chip } from "@/components/discover/discover-chips";
import type { PhoneAction } from "@/components/phone-nav/phone-more-sheet";

export type ToolView = "all" | "recent" | "favorites";
/** How many rows Recent shows: the most recently edited ones. */
export const recentLimit = 10;

/** The rows of a view: Recent is the most recently edited first, Favorites the starred ones. */
export function toolView<T>(rows: readonly T[], view: ToolView, editedAt: (row: T) => string | null | undefined, starred?: (row: T) => boolean): T[] {
  if (view === "favorites") return rows.filter((row) => starred?.(row));
  if (view === "all") return [...rows];
  const at = (row: T) => Date.parse(editedAt(row) ?? "") || 0;
  return [...rows].sort((a, b) => at(b) - at(a)).slice(0, recentLimit);
}

/**
 * The chips (All, Recent, and Favorites where the list has a real star) and the ••• entries of the list's status filter. A chosen filter shows as one
 * more chip, which clears it, so what the list leaves out is always visible. A single choice is no choice: then there are no chips to draw.
 */
export function useToolChips<F extends string>({ view, onView, recent = true, favorites = false, filters, filter, onFilter }: {
  view: ToolView; onView: (view: ToolView) => void; /** Off where the records keep no edit time. */ recent?: boolean; favorites?: boolean;
  filters: readonly { id: F; label: string }[]; filter: F | null; onFilter: (filter: F | null) => void;
}): { chips: Chip[]; actions: PhoneAction[] } {
  const t = useTranslations("ComponentsAppShell");
  const chosen = filters.find((entry) => entry.id === filter);
  const views: ToolView[] = ["all", ...(recent ? ["recent" as const] : []), ...(favorites ? ["favorites" as const] : [])];
  const chips: Chip[] = views
    .map((id) => ({ id, label: t(`toolRows.${id}`), active: view === id, onSelect: () => onView(id) }));
  if (chosen) chips.push({ id: "filter", label: chosen.label, icon: X, active: true, removable: true, testId: "tool-filter", onSelect: () => onFilter(null) });
  const actions = filters.map((entry): PhoneAction => ({ id: `filter-${entry.id}`, label: t("toolRows.filter", { name: entry.label }), icon: ListFilter,
    checked: filter === entry.id, onSelect: () => onFilter(filter === entry.id ? null : entry.id) }));
  return { chips: chips.length > 1 ? chips : [], actions };
}
