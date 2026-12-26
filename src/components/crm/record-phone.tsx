/** Derived from Shadcn UI Kit item profile-block2 (free), registry retrieved 2026-11-27, approved 2026-11-27 (link in bio; reused for Harvest Mobile M4 row 26). Visual reference only; local changes: docs/ui-sources.md. */
"use client";
import { createContext, useContext, useState } from "react";
import { StickyNote } from "lucide-react";
import { ChipRow } from "@/components/discover/discover-chips";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type RecordTab = { id: string; label: string };
const RecordTabContext = createContext<{ tab: string; setTab: (tab: string) => void } | null>(null);

/**
 * A record page on a phone (Harvest Mobile M4, prototype contactDetail and companyDetail): the regions of the shared RecordGrid become pill tabs
 * (globals.css hides the regions of the other tabs below lg with the phone menu on). `heading` is the record kind the phone header's title pill
 * shows ("Person"); the record's own name stays the page's h1. Desktop shows every region, as before.
 */
export function RecordPhoneTabs({ heading, children, initial = "overview" }: { heading: string; children: React.ReactNode; initial?: string }) {
  const [tab, setTab] = useState(initial);
  return <RecordTabContext.Provider value={{ tab, setTab }}>
    <div data-record-tab={tab} data-phone-heading={heading} className="space-y-4">{children}</div>
  </RecordTabContext.Provider>;
}

/** The record's pill tabs (the shared ChipRow, product-list5), on a phone only. */
export function RecordPhoneTabBar({ label, tabs }: { label: string; tabs: RecordTab[] }) {
  const context = useContext(RecordTabContext);
  if (!context) return null;
  return <ChipRow label={label} labelHidden className="hidden phone-page:mb-2! phone-page:flex" chips={tabs.map((tab) => ({ id: tab.id, label: tab.label, active: context.tab === tab.id, onSelect: () => context.setTab(tab.id) }))} />;
}

/**
 * The history region's tabs (Activity, Consent history). On desktop they are the region's own tab list; on a phone the record's pill tabs choose
 * the panel and this tab list is hidden, so the page has one row of tabs.
 */
export function RecordHistoryTabs({ tabs }: { tabs: (RecordTab & { content: React.ReactNode })[] }) {
  const context = useContext(RecordTabContext);
  const [own, setOwn] = useState(tabs[0]!.id);
  const value = context && tabs.some((tab) => tab.id === context.tab) ? context.tab : own;
  return <Tabs value={value} onValueChange={(next) => { setOwn(next); if (context && context.tab !== "overview") context.setTab(next); }} className="gap-3">
    <TabsList className="phone-page:hidden">{tabs.map((tab) => <TabsTrigger key={tab.id} value={tab.id}>{tab.label}</TabsTrigger>)}</TabsList>
    {/* The first panel holds the note being written: it stays mounted, so a look at another tab loses nothing. */}
    {tabs.map((tab, at) => <TabsContent key={tab.id} value={tab.id} forceMount={at === 0 ? true : undefined} className="data-[state=inactive]:hidden">{tab.content}</TabsContent>)}
  </Tabs>;
}

/** The phone profile's Note button (prototype quick actions): opens the Activity tab and puts the cursor in the note composer. */
export function RecordPhoneNoteButton({ label }: { label: string }) {
  const context = useContext(RecordTabContext);
  return <Button type="button" variant="outline" className="h-11 min-w-0 flex-1 rounded-xl" onClick={() => {
    context?.setTab("activity");
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('[data-record-region="history"] textarea')?.focus());
  }}><StickyNote aria-hidden="true" /><span className="truncate">{label}</span></Button>;
}
