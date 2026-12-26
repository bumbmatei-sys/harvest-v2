"use client";
import { useRef } from "react";
import { useTranslations } from "next-intl";
import { FilterChip } from "@/components/discover/discover-chips";
import type { SettingsContext } from "@/lib/settings-sections";
import { cn } from "@/lib/utils";

const views: readonly SettingsContext[] = ["ministry", "personal"];

/**
 * The Ministry / Personal switch: our chips in the computer's Settings window, underline tabs on the phone list (the reference's drawing). Inside a ministry the
 * context decides which view opens; this lets a person with a ministry reach their personal settings and back. Arrow keys move between the two tabs.
 */
export function SettingsViewTabs({ view, onView, className, start = false }: { view: SettingsContext; onView: (view: SettingsContext) => void; className?: string; /** The phone list draws them as the reference does: at the start, underlined in the text colour. */ start?: boolean }) {
  const t = useTranslations("SettingsDialog.views"), list = useRef<HTMLDivElement>(null);
  function onKeyDown(event: React.KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? views[0] : event.key === "End" ? views[1] : views[(views.indexOf(view) + 1) % views.length];
    onView(next); list.current?.querySelector<HTMLElement>(`[data-view="${next}"]`)?.focus();
  }
  const tab = (id: SettingsContext) => ({ role: "tab", id: `settings-view-${id}`, "data-view": id, "aria-selected": view === id, tabIndex: view === id ? 0 : -1 }) as const;
  return <div ref={list} role="tablist" aria-label={t("label")} onKeyDown={onKeyDown} className={cn("flex", start ? "gap-6 border-b ps-0.5" : "gap-2", className)} data-settings-views="">
    {views.map((id) => !start ? <FilterChip key={id} chip={{ label: t(id), active: view === id, onSelect: () => onView(id) }} className="min-h-11" aria-pressed={undefined} {...tab(id)} /> : <button key={id} type="button" {...tab(id)} onClick={() => onView(id)}
      className={cn("-mb-px min-h-11 min-w-11 border-b-2 text-sm font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
        view === id ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{t(id)}</button>)}
  </div>;
}
