"use client";
import { startTransition, useOptimistic } from "react";
import { useSearchParams } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { mergedHistoryState } from "@/lib/back-layers";
import { cn } from "@/lib/utils";

export type ProjectTab = { id: string; label: string };

/** Opens a project tab from anywhere on the screen (a stat tile, the team avatars, an options row): the address names the open tab, so this only rewrites `?tab=`. */
export function openProjectTab(id: string, first = "overview") {
  const url = new URL(window.location.href);
  if (id === first) url.searchParams.delete("tab"); else url.searchParams.set("tab", id);
  window.history.replaceState(mergedHistoryState(window.history.state), "", url);
}

/**
 * The project screen's record tabs on the shared shadcn `Tabs` (tablist, tab and tabpanel roles, arrow keys), switching between panels the server already
 * rendered (all kept mounted, so a tab keeps its state while another is open). These are tabs inside one record, not navigation rows. The open tab is kept in `?tab=` and follows it when the address changes after mount.
 */
export function ProjectTabs({ label, tabs, panels }: { label: string; tabs: ProjectTab[]; panels: Record<string, React.ReactNode> }) {
  // `?tab=` names the open tab, so it can never differ from the address. A tap answers at once with an optimistic value that React drops when the
  // address change has been applied, also when the address has meanwhile gone back to what it was (a tap, then a quick Back).
  const [shown, setShown] = useOptimistic(useSearchParams().get("tab"));
  const tab = tabs.some((entry) => entry.id === shown) ? shown! : tabs[0]!.id;
  function select(id: string) {
    startTransition(() => {
      setShown(id);
      openProjectTab(id, tabs[0]!.id);
    });
  }
  return <Tabs value={tab} onValueChange={select} className="gap-4" data-project-tab={tab}>
    <div className={cn("sticky top-0 z-10 -mx-4 bg-background px-4 py-1 lg:mx-0 lg:px-0", tabs.length < 2 && "sr-only")} data-project-tabs-bar=""><TabsList aria-label={label} className="w-full">{tabs.map((entry) => <TabsTrigger key={entry.id} value={entry.id} className="flex-1">{entry.label}</TabsTrigger>)}</TabsList></div>
    {tabs.map((entry) => <TabsContent key={entry.id} value={entry.id} forceMount className="space-y-4 data-[state=inactive]:hidden" data-project-panel={entry.id}>{panels[entry.id]}</TabsContent>)}
  </Tabs>;
}
