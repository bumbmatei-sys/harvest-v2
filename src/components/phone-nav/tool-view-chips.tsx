/** Harvest-owned: the phone's All / Recent (and Favorites) chips on the desktop tool lists, the same words and the same ChipRow. */
"use client";
import { useTranslations } from "next-intl";
import { ChipRow } from "@/components/discover/discover-chips";
import type { ToolView } from "@/components/phone-nav/tool-chips";
import { cn } from "@/lib/utils";

export function ToolViewChips({ view, onView, favorites = false, label, className }: { view: ToolView; onView: (view: ToolView) => void; favorites?: boolean; label: string; className?: string }) {
  const t = useTranslations("ComponentsAppShell");
  const views: ToolView[] = ["all", "recent", ...(favorites ? ["favorites" as const] : [])];
  return <div className={cn("phone-list:hidden", className)} data-tool-views="">
    <ChipRow label={label} labelHidden className="mx-0 px-0" chips={views.map((id) => ({ id, label: t(`toolRows.${id}`), active: view === id, onSelect: () => onView(id) }))} />
  </div>;
}
