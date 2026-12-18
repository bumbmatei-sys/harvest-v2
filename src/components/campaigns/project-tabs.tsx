"use client";
import { useState } from "react";
import { ChipRow } from "@/components/discover/discover-chips";

export type ProjectTab = { id: string; label: string };

/**
 * The project screen's record tabs: shared pill chips (product-list5 `ChipRow`, also used by the record pages) switch between panels the server already
 * rendered. These are tabs inside one record, not navigation rows. The open tab is kept in `?tab=` so a reload or shared link lands on it.
 */
export function ProjectTabs({ label, tabs, initial, panels }: { label: string; tabs: ProjectTab[]; initial: string; panels: Record<string, React.ReactNode> }) {
  const [tab, setTab] = useState(tabs.some((entry) => entry.id === initial) ? initial : tabs[0]!.id);
  function select(id: string) {
    setTab(id);
    const url = new URL(window.location.href);
    if (id === tabs[0]!.id) url.searchParams.delete("tab"); else url.searchParams.set("tab", id);
    window.history.replaceState(null, "", url);
  }
  return <div className="space-y-4" data-project-tab={tab}>
    <ChipRow label={label} labelHidden chips={tabs.map((entry) => ({ id: entry.id, label: entry.label, active: tab === entry.id, onSelect: () => select(entry.id) }))} />
    {tabs.map((entry) => <section key={entry.id} id={`project-panel-${entry.id}`} aria-label={entry.label} hidden={tab !== entry.id} className="space-y-4" data-project-panel={entry.id}>{panels[entry.id]}</section>)}
  </div>;
}
