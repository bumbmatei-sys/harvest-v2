"use client";
import { useSearchParams } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type ProjectTab = { id: string; label: string };

/**
 * The project screen's record tabs on the shared shadcn `Tabs` (tablist, tab and tabpanel roles, arrow keys), switching between panels the server already
 * rendered (all kept mounted, so a tab keeps its state while another is open). These are tabs inside one record, not navigation rows. The open tab is kept in `?tab=` and follows it when the address changes after mount.
 */
export function ProjectTabs({ label, tabs, panels }: { label: string; tabs: ProjectTab[]; panels: Record<string, React.ReactNode> }) {
  // The address is the only state: `?tab=` (kept in step by Next when the history changes) names the open tab, the first tab when it is missing or unknown.
  const param = useSearchParams().get("tab"), tab = tabs.some((entry) => entry.id === param) ? param! : tabs[0]!.id;
  function select(id: string) {
    const url = new URL(window.location.href);
    if (id === tabs[0]!.id) url.searchParams.delete("tab"); else url.searchParams.set("tab", id);
    window.history.replaceState(null, "", url);
  }
  return <Tabs value={tab} onValueChange={select} className="gap-4" data-project-tab={tab}>
    <TabsList aria-label={label}>{tabs.map((entry) => <TabsTrigger key={entry.id} value={entry.id}>{entry.label}</TabsTrigger>)}</TabsList>
    {tabs.map((entry) => <TabsContent key={entry.id} value={entry.id} forceMount className="space-y-4 data-[state=inactive]:hidden" data-project-panel={entry.id}>{panels[entry.id]}</TabsContent>)}
  </Tabs>;
}
