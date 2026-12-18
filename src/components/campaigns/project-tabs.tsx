"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type ProjectTab = { id: string; label: string };

/** Opens a project tab from anywhere on the screen (a stat tile, the team avatars, an options row): the address names the open tab, so this only rewrites `?tab=`. */
export function openProjectTab(id: string, first = "overview") {
  const url = new URL(window.location.href);
  if (id === first) url.searchParams.delete("tab"); else url.searchParams.set("tab", id);
  window.history.replaceState(null, "", url);
}

/**
 * The project screen's record tabs on the shared shadcn `Tabs` (tablist, tab and tabpanel roles, arrow keys), switching between panels the server already
 * rendered (all kept mounted, so a tab keeps its state while another is open). These are tabs inside one record, not navigation rows. The open tab is kept in `?tab=` and follows it when the address changes after mount.
 */
export function ProjectTabs({ label, tabs, panels }: { label: string; tabs: ProjectTab[]; panels: Record<string, React.ReactNode> }) {
  // `?tab=` names the open tab. The tab is also held locally so a tap answers at once; when the address changes (back or forward, a shared link, another
  // `?tab=` navigation) the tab follows it, in the order the changes arrive.
  const param = useSearchParams().get("tab"), fromAddress = (value: string | null) => tabs.some((entry) => entry.id === value) ? value! : tabs[0]!.id;
  const [tab, setTab] = useState(fromAddress(param)), [seen, setSeen] = useState(param);
  if (param !== seen) { setSeen(param); setTab(fromAddress(param)); }
  function select(id: string) {
    setTab(id);
    openProjectTab(id, tabs[0]!.id);
  }
  return <Tabs value={tab} onValueChange={select} className="gap-4" data-project-tab={tab}>
    <div className="sticky top-0 z-10 -mx-4 bg-background px-4 py-1 lg:mx-0 lg:px-0" data-project-tabs-bar=""><TabsList aria-label={label} className="w-full">{tabs.map((entry) => <TabsTrigger key={entry.id} value={entry.id} className="flex-1">{entry.label}</TabsTrigger>)}</TabsList></div>
    {tabs.map((entry) => <TabsContent key={entry.id} value={entry.id} forceMount className="space-y-4 data-[state=inactive]:hidden" data-project-panel={entry.id}>{panels[entry.id]}</TabsContent>)}
  </Tabs>;
}
