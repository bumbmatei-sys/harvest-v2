"use client";
import { useRef } from "react";
import { useTranslations } from "next-intl";
import type { SettingsContext } from "@/lib/settings-sections";
import { cn } from "@/lib/utils";

const views: readonly SettingsContext[] = ["ministry", "personal"];

/**
 * The Ministry / Personal switch of the Settings home as underline tabs (the #617 pattern: no pill switch). Inside a ministry the context decides which view
 * opens; this lets a person with a ministry reach their personal settings and back. Arrow keys move between the two tabs.
 */
export function SettingsViewTabs({ view, onView, className, start = false }: { view: SettingsContext; onView: (view: SettingsContext) => void; className?: string; /** The phone list draws them as the reference does: at the start, underlined in the text colour. */ start?: boolean }) {
  const t = useTranslations("SettingsDialog.views"), list = useRef<HTMLDivElement>(null);
  function onKeyDown(event: React.KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? views[0] : event.key === "End" ? views[1] : views[(views.indexOf(view) + 1) % views.length];
    onView(next); list.current?.querySelector<HTMLElement>(`[data-view="${next}"]`)?.focus();
  }
  return <div ref={list} role="tablist" aria-label={t("label")} onKeyDown={onKeyDown} className={cn("flex border-b", start && "gap-6 ps-0.5", className)} data-settings-views="">
    {views.map((id) => <button key={id} type="button" role="tab" id={`settings-view-${id}`} data-view={id} aria-selected={view === id} tabIndex={view === id ? 0 : -1} onClick={() => onView(id)}
      className={cn("-mb-px min-h-11 border-b-2 text-sm font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50", start ? "min-w-11" : "flex-1 px-3",
        view === id ? cn("text-foreground", start ? "border-foreground" : "border-primary") : "border-transparent text-muted-foreground hover:text-foreground")}>{t(id)}</button>)}
  </div>;
}
