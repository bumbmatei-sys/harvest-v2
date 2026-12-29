"use client";
import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { PanelRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { historyOwnsMark, mergedHistoryState, withoutHarvestMarks, withoutHistoryKey } from "@/lib/back-layers";
import { parseSidePane, sameSidePane, sidePaneParam, withSidePane, type SidePaneSwitches, type SidePaneTarget } from "@/lib/side-pane";

type SidePaneApi = {
  /** The ministry the pane's views read from; views need one, so outside a ministry nothing opens. */
  tenantId?: string;
  switches: SidePaneSwitches;
  target: SidePaneTarget | null;
  /** Opens (or switches) the pane. The first open adds a history entry, so Back closes it. */
  open: (target: SidePaneTarget, opener?: HTMLElement | null) => void;
  close: () => void;
  /** Where focus goes back to when the pane closes. */
  opener: React.RefObject<HTMLElement | null>;
};
const SidePaneContext = createContext<SidePaneApi | null>(null);
const sidePaneMark = "harvestSidePane";
const current = () => `${window.location.pathname}${window.location.search}${window.location.hash}`;
let sidePaneSerial = 0;

/** Mirrors the pane parameter into state; kept in its own Suspense boundary so reading the address never suspends the shell. */
function PaneParam({ onChange }: { onChange: (value: string | null) => void }) {
  const value = useSearchParams().get(sidePaneParam);
  useEffect(() => { onChange(value); }, [value, onChange]);
  return null;
}

export function SidePaneProvider({ tenantId, switches, children }: { tenantId?: string; switches: SidePaneSwitches; children: React.ReactNode }) {
  const [raw, setRaw] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  // Token of the history entry this page pushed, so closing only calls back() when that mark is still on top.
  const pushed = useRef<string | null>(null);
  const target = useMemo(() => tenantId ? parseSidePane(raw, switches) : null, [raw, switches, tenantId]);
  const open = useCallback((next: SidePaneTarget, from?: HTMLElement | null) => {
    if (!tenantId) return;
    if (from !== undefined) opener.current = from;
    const known = parseSidePane(new URLSearchParams(window.location.search).get(sidePaneParam), switches);
    if (sameSidePane(known, next)) return;
    const href = withSidePane(current(), next);
    // Next.js syncs native history calls into useSearchParams without a server round trip.
    if (known) window.history.replaceState(mergedHistoryState(window.history.state), "", href);
    else {
      const token = `${Date.now().toString(36)}-${++sidePaneSerial}`;
      window.history.pushState(mergedHistoryState(withoutHarvestMarks(window.history.state), { [sidePaneMark]: token }), "", href);
      pushed.current = token;
    }
  }, [switches, tenantId]);
  const close = useCallback(() => {
    const token = pushed.current;
    pushed.current = null;
    if (token !== null && historyOwnsMark(window.history.state, sidePaneMark, token)) { window.history.back(); return; }
    window.history.replaceState(withoutHistoryKey(window.history.state, sidePaneMark), "", withSidePane(current(), null));
  }, []);
  // Leaving the entry by any route (Back, a link) means a later close must not go back again.
  useEffect(() => { if (!target) pushed.current = null; }, [target]);
  const value = useMemo(() => ({ tenantId, switches, target, open, close, opener }), [tenantId, switches, target, open, close]);
  return <SidePaneContext.Provider value={value}>
    <Suspense fallback={null}><PaneParam onChange={setRaw} /></Suspense>
    {children}
  </SidePaneContext.Provider>;
}

/** The pane API, or null outside the AppShell (a page rendered without the shell simply gets no open buttons). */
export function useSidePane() { return useContext(SidePaneContext); }

/**
 * The shared "Open in side pane" icon button for any module: 44px on phones, compact from lg. Renders nothing outside the shell or a ministry.
 * The pane re-checks access when it loads, so the button never decides what may be shown.
 */
export function SidePaneButton({ target, name, className }: { target: SidePaneTarget; name: string; className?: string }) {
  const t = useTranslations("SidePane");
  const pane = useSidePane();
  if (!pane?.tenantId) return null;
  const active = sameSidePane(pane.target, target);
  return <Button type="button" variant="ghost" size="icon" data-side-pane-open aria-pressed={active} aria-label={t("openInPane", { name })} title={t("openInPane", { name })}
    onClick={(event) => pane.open(target, event.currentTarget)} className={cn("size-11 shrink-0 text-muted-foreground lg:size-8", active && "bg-accent text-foreground", className)}>
    <PanelRight aria-hidden="true" />
  </Button>;
}
