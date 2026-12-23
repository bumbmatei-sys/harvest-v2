/** Derived from Shadcn UI Kit item tabs8 (free), registry retrieved 2026-12-11, approved 2026-12-11 (Office browser). Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { AppWindowIcon, PlusIcon, XIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { browserFavicon } from "@/lib/office/browser";
import { cn } from "@/lib/utils";

export type BrowserTabView = { id: string; title: string; address: string | null };

/** The site's icon from its own /favicon.ico, loaded by the person's browser with no referrer; a browser window when there is none or it fails. */
export function TabFavicon({ address, className }: { address: string | null; className?: string }) {
  const source = address ? browserFavicon(address) : null;
  const [failed, setFailed] = React.useState<string | null>(null);
  if (!source || failed === source) return <AppWindowIcon aria-hidden="true" className={cn("size-4 shrink-0 opacity-60", className)} />;
  // eslint-disable-next-line @next/next/no-img-element -- a third-party icon the browser loads directly; Harvest never fetches or optimizes it.
  return <img src={source} alt="" aria-hidden="true" width={16} height={16} referrerPolicy="no-referrer" loading="lazy" onError={() => setFailed(source)}
    className={cn("size-4 shrink-0 rounded-sm", className)} />;
}

/**
 * The tab strip: tabs8's pill tabs (primary fill on the open tab) in a sideways-scrolling area, each with the site's icon, its host and a close mark,
 * then the + button. The close mark is not a separate control inside the tab (a tab holds no nested button); keyboard users close a tab with Delete
 * or Ctrl/Cmd+W, and the More menu has Close tab.
 */
export function BrowserTabStrip({ tabs, max, onClose, onNew }: { tabs: BrowserTabView[]; max: number; onClose: (id: string) => void; onNew: () => void }) {
  const t = useTranslations("OfficeBrowser");
  const full = tabs.length >= max;
  return (
    <div className="flex min-w-0 items-center gap-2" data-testid="browser-tab-strip">
      <ScrollArea className="min-w-0 flex-1">
        <TabsList variant="line" aria-label={t("tabs")} className="text-foreground h-auto gap-2 rounded-none bg-transparent px-0 py-1">
          {tabs.map((tab) => (
            <TabsTrigger
              key={tab.id}
              value={tab.id}
              data-testid="browser-tab"
              title={tab.title}
              onKeyDown={(event) => { if (event.key === "Delete") { event.preventDefault(); onClose(tab.id); } }}
              className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground dark:data-[state=active]:text-primary-foreground rounded-full data-[state=active]:shadow-none [&>span]:after:hidden max-w-56"
            >
              <TabFavicon address={tab.address} className="-ms-0.5 me-1.5" />
              <span className="min-w-0 truncate">{tab.title}</span>
              <Badge
                asChild
                variant="secondary"
                className="bg-primary/15 in-data-[state=active]:bg-muted/20 in-data-[state=active]:text-primary-foreground ms-1.5 size-5 min-w-5 rounded-full p-0"
              >
                <span aria-hidden="true" data-testid="browser-tab-close" title={t("closeTab", { title: tab.title })}
                  onMouseDown={(event) => { event.stopPropagation(); event.preventDefault(); }}
                  onClick={(event) => { event.stopPropagation(); onClose(tab.id); }}>
                  <XIcon className="size-3" />
                </span>
              </Badge>
            </TabsTrigger>
          ))}
        </TabsList>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
      <Button type="button" variant="outline" size="icon" className="shrink-0 rounded-full max-lg:size-11" onClick={onNew} disabled={full}
        aria-label={t("newTab")} title={full ? t("tabLimit", { max }) : t("newTab")} data-testid="browser-new-tab">
        <PlusIcon aria-hidden="true" />
      </Button>
    </div>
  );
}
