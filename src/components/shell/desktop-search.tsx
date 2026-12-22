"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { Command, CommandInput, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SidebarGroup, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { EmptyState } from "@/components/empty-state";
import { SearchResults, useAppSearch } from "@/components/phone-nav/search";
import { RailFace, railEntry } from "@/components/shell/icon-rail";
import type { PhoneTab } from "@/lib/navigation";
import type { PhoneApp } from "@/lib/phone-apps";

/** Desktop search: the sidebar's Search row and Ctrl/Cmd+K open the shadcn command palette over the same results as the phone's search. */
export function DesktopSearch({ tabs, tenantId, apps }: { tabs: PhoneTab[]; tenantId: string; apps: readonly PhoneApp[] }) {
  const t = useTranslations("ComponentsAppShell");
  const { state, isMobile } = useSidebar();
  const [open, setOpen] = useState(false), [query, setQuery] = useState("");
  const results = useAppSearch({ tabs, tenantId, apps, open, query });
  const change = (value: boolean) => { setOpen(value); if (!value) { setQuery(""); results.reset(); } };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.defaultPrevented) return;
      // A text editor keeps its own Ctrl/Cmd+K (links).
      if ((event.target as HTMLElement | null)?.isContentEditable || !window.matchMedia("(min-width: 1024px)").matches) return;
      event.preventDefault(); setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (isMobile) return null;
  const icon = <Search aria-hidden="true" />, label = t("phoneSearchTitle");
  return <>
    <SidebarGroup className="px-[13px] pt-1 pb-0 group-data-[collapsible=icon]:px-0"><SidebarMenu><SidebarMenuItem>
      {state === "collapsed"
        ? <SidebarMenuButton className={railEntry} onClick={() => setOpen(true)} data-desktop-search="" aria-keyshortcuts="Control+K Meta+K"><RailFace icon={icon} name={label} /></SidebarMenuButton>
        : <SidebarMenuButton onClick={() => setOpen(true)} data-desktop-search="" aria-keyshortcuts="Control+K Meta+K" className="h-9 rounded-[10px] bg-background text-muted-foreground shadow-xs">{icon}<span>{label}</span></SidebarMenuButton>}
    </SidebarMenuItem></SidebarMenu></SidebarGroup>
    <Dialog open={open} onOpenChange={change}>
      <DialogContent showCloseButton={false} className="gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">{t("phoneSearch")}</DialogTitle>
        <DialogDescription className="sr-only">{t("phoneSearchPlaceholder")}</DialogDescription>
        {/* The matching is ours (pages by name here, records from the server), so cmdk does not filter again. */}
        <Command shouldFilter={false} loop>
          <CommandInput aria-label={t("phoneSearch")} placeholder={t("phoneSearchHarvest")} value={query} onValueChange={setQuery} />
          <CommandList className="max-h-[min(60dvh,28rem)] px-2 pb-2" data-desktop-search-results="">
            <SearchResults results={results} done={() => change(false)} />
            {results.empty && <div role="status"><EmptyState icon={Search} size="compact" title={t("phoneSearchNoMatch")} /></div>}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  </>;
}
