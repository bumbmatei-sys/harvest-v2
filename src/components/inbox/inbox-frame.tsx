/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/mail/components/mail.tsx (three panes, one pane at a time on phones); code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

/** Item style shared by the folder panels of every inbox (44px on touch screens, 36px from 1024px). */
export const inboxNavItem = "flex min-h-11 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:min-h-9";

/** The one Hide/Show conversations button; a conversation's header draws it first, so it stays in one place with the list open or hidden. */
const ToggleContext = createContext<React.ReactNode>(null);
export function ListToggleSlot() { return <>{useContext(ToggleContext)}</>; }

/** List pane collapse state. The toggle is one button that stays where it is, so focus stays on it. */
export function useCollapsibleList() {
  const [listOpen, setListOpen] = useState(true), button = useRef<HTMLButtonElement | null>(null), held = useRef(false), toggled = useRef(false);
  // Moving between the empty pane and a conversation's header redraws the button: focus follows it after a toggle, and when a conversation that was
  // still loading replaces the header under it.
  const toggleRef = useCallback((next: HTMLButtonElement | null) => {
    if (next) { button.current = next; if (held.current) { held.current = false; next.focus(); } return; }
    if (button.current && document.activeElement === button.current) { held.current = true; queueMicrotask(() => { held.current = false; }); }
    button.current = null;
  }, []);
  useEffect(() => { if (toggled.current) { toggled.current = false; button.current?.focus(); } }, [listOpen]);
  const toggleList = (open: boolean) => { toggled.current = true; setListOpen(open); };
  return { listOpen, toggleList, toggleRef };
}

/**
 * The one inbox frame (Social inbox and Office mail): a bordered card holding a folder pane, the list pane and the thread pane. Three panes from 1280px,
 * list and thread from 768px, one pane at a time on phones (the thread replaces the list while `selected`). The folder pane is the shell's contextual sidebar
 * when `hosted` (portalled into `slot`); otherwise it stays inline from 1280px and opens in a sheet below that. Each module owns its own data, copy and
 * permissions; this frame owns only the layout and the pane switching.
 */
export function InboxFrame({ testId = "inbox", hosted, slot, filterPane, labels, paneOpen, onPaneOpenChange, selected, listOpen, list, thread, toggleRef, onToggleList, toggleLabels, headerless = !selected, toggleRow = "min-h-16 items-center px-4", title, titleAlways = false, mail = false }: {
  testId?: string; hosted: boolean; slot: HTMLElement | null; filterPane: React.ReactNode;
  labels: { filters: string; filtersDescription: string; thread: string };
  paneOpen: boolean; onPaneOpenChange: (open: boolean) => void;
  /** True while a conversation is open: on phones the list hides. */
  selected: boolean; listOpen: boolean; list: React.ReactNode; thread: React.ReactNode;
  /** Hide or show the list (768px and up); none when the folder pane is inline. */
  toggleRef?: React.Ref<HTMLButtonElement>; onToggleList?: (open: boolean) => void; toggleLabels?: { show: string; hide: string };
  /** The right-hand pane has no conversation header (nothing open, or a new draft): the button stands at its top left. */
  headerless?: boolean;
  /** The padding and height of the conversation header, so the button stands at the same spot with or without one. */
  toggleRow?: string;
  /** The page's title, kept as a hidden heading while the list (which shows it) is hidden. */
  title: string;
  /** The panel's visible title is not the page's (mail shows the folder's name): keep the hidden heading with the list open too. */
  titleAlways?: boolean;
  /** The email layout: a 408px list, and between 1024px and 1279px the list or the conversation, never both squeezed. */
  mail?: boolean;
}) {
  const button = onToggleList && toggleLabels && <Button ref={toggleRef} type="button" variant="ghost" size="icon-responsive" className={mail ? "shrink-0 max-xl:hidden" : "shrink-0 max-md:hidden"} aria-expanded={listOpen} aria-controls="inbox-list-pane"
    aria-label={listOpen ? toggleLabels.hide : toggleLabels.show} onClick={() => onToggleList(!listOpen)} data-testid={listOpen ? "list-collapse" : "list-expand"}>{listOpen ? <PanelLeftClose aria-hidden="true" /> : <PanelLeftOpen aria-hidden="true" />}</Button>;
  return <ToggleContext.Provider value={button}>
    <div className={`flex flex-col overflow-hidden md:h-[calc(100dvh-11.5rem)] lg:-mt-4 lg:h-[calc(100dvh-6.5rem)] md:min-h-[32rem] md:flex-row ${mail ? "" : "rounded-xl border bg-card"}`} data-testid={testId}>
      {titleAlways && <h1 className="sr-only">{title}</h1>}
      {hosted ? slot && createPortal(filterPane, slot)
        : <aside className="hidden overflow-y-auto border-r xl:block xl:w-64 xl:shrink-0" aria-label={labels.filters}>{filterPane}</aside>}
      <div id="inbox-list-pane" className={mail ? `min-h-0 min-w-0 flex-col xl:w-[408px] xl:shrink-0 xl:border-r ${selected ? "hidden" : "flex flex-1 xl:flex-none"} ${selected ? (listOpen ? "xl:flex" : "xl:hidden") : ""}`
        : `min-h-0 min-w-0 flex-col md:w-[22rem] md:shrink-0 md:border-r xl:w-[24rem] ${selected ? "hidden" : "flex"} ${listOpen ? "md:flex" : "md:hidden"}`}>{list}</div>
      <section className={`min-h-0 min-w-0 flex-1 flex-col ${mail ? "relative" : ""} ${selected ? "flex" : mail ? "hidden xl:flex" : "hidden md:flex"}`} aria-label={labels.thread} data-testid="thread-pane" data-list-toggle={mail && button ? "" : undefined}>
        {!titleAlways && !listOpen && <h1 className="sr-only max-md:hidden">{title}</h1>}
        {headerless && button && <div className={mail ? "absolute start-6 top-3 z-10 flex h-[46px] items-center max-xl:hidden" : `hidden md:flex ${toggleRow}`}>{button}</div>}
        {thread}
      </section>
    </div>
    {!hosted && <Sheet open={paneOpen} onOpenChange={onPaneOpenChange}>
      <SheetContent side="left" className="w-[min(20rem,90vw)] overflow-y-auto p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
        <SheetHeader><SheetTitle>{labels.filters}</SheetTitle><SheetDescription className="sr-only">{labels.filtersDescription}</SheetDescription></SheetHeader>
        {filterPane}
      </SheetContent>
    </Sheet>}
  </ToggleContext.Provider>;
}
