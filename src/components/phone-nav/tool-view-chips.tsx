/** Harvest-owned: the phone's All / Recent (and Favorites) chips on the desktop tool lists, the same words and the same ChipRow. */
"use client";
import { useTranslations } from "next-intl";
import { ChipRow, type Chip } from "@/components/discover/discover-chips";
import type { ToolView } from "@/components/phone-nav/tool-chips";
import { cn } from "@/lib/utils";

export function ToolViewChips({ view, onView, favorites = false, label, className }: { view: ToolView; onView: (view: ToolView) => void; favorites?: boolean; label: string; className?: string }) {
  const t = useTranslations("ComponentsAppShell");
  const views: ToolView[] = ["all", "recent", ...(favorites ? ["favorites" as const] : [])];
  return <div className={cn("phone-list:hidden", className)} data-tool-views="">
    <ChipRow label={label} labelHidden className="mx-0 px-0" chips={views.map((id) => ({ id, label: t(`toolRows.${id}`), active: view === id, onSelect: () => onView(id) }))} />
  </div>;
}

/**
 * One row for a list with two choices (state or kind, then Recent and Favorites after a thin line): never two rows that both start with "All". The second
 * group switches on and off; it narrows the list and never changes the order a person chose.
 */
export function useOneRowChips(kinds: readonly Chip[], view: ToolView, onView: (view: ToolView) => void, views: readonly Exclude<ToolView, "all">[]): Chip[] {
  const t = useTranslations("ComponentsAppShell");
  return [...kinds, ...views.map((id, index): Chip => ({ id, label: t(`toolRows.${id}`), active: view === id, divider: index === 0, removable: true, onSelect: () => onView(view === id ? "all" : id) }))];
}
