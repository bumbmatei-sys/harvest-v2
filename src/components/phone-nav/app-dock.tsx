"use client";
import { EarlyTap } from "@/components/early-tap";
import { useBackLayer } from "@/hooks/use-back-layer";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { ArrowDownIcon, ArrowUpIcon, BibleIcon, GridIcon } from "@/lib/phone-icons";
import { cn } from "@/lib/utils";
import { GlassSelection } from "@/components/ui/glass-selection";
import { GlassRim } from "@/components/ui/glass-rim";
import { resetScrollChrome, useScrollChrome } from "./scroll-chrome";
import { dockChosenClass, dockDotClass, dockFadeClass, dockPanelClass, dockRootClass, dockRowClass, dockSelectionClass, dockTabClass } from "./dock-look";
import { useDockMotion } from "./dock-motion";
import { onDockIntent } from "./dock-intent";
import { useSheetSwipe } from "@/components/ui/sheet-swipe";
import { PHONE_MEMORY_EVENT, readLastTool, type DockMode } from "@/lib/phone-memory";
import { drawerTiles, ministryToolIcons, type PhoneApp, type PhoneTone } from "@/lib/phone-apps";

export type DockApp = PhoneApp & { unread?: boolean };

const toneBg: Record<PhoneTone, string> = {
  blue: "bg-[var(--hv-tile-blue)]", violet: "bg-[var(--hv-tile-violet)]", rose: "bg-[var(--hv-tile-rose)]", teal: "bg-[var(--hv-tile-teal)]",
  orange: "bg-[var(--hv-tile-orange)]", gold: "bg-[var(--hv-tile-gold)]", slate: "bg-[var(--hv-tile-slate)]", green: "bg-[var(--hv-tile-green)]",
  fuchsia: "bg-[var(--hv-tile-fuchsia)]", sky: "bg-[var(--hv-tile-sky)]", lime: "bg-[var(--hv-tile-lime)]", indigo: "bg-[var(--hv-tile-indigo)]",
};
/** The coloured app tile (36px in the grid, 32px elsewhere): the same tile everywhere an app is drawn. */
export function AppTile({ app, className, soft }: { app: Pick<DockApp, "icon" | "tone" | "drawer">; className?: string; soft?: boolean }) {
  const Icon = app.icon;
  if (soft) return <span aria-hidden="true" style={{ "--tile": tileColour(app) } as React.CSSProperties} className={cn("hv-soft-tile grid size-8 shrink-0 place-items-center rounded-[9px]", className)}><Icon className="size-[18px] stroke-[1.75]" /></span>;
  return <span aria-hidden="true" style={app.drawer && { background: `var(--hv-drawer-${app.drawer})` }} className={cn("grid size-8 shrink-0 place-items-center rounded-[9px] text-[var(--hv-tile-fg)] shadow-[inset_0_1px_1px_var(--hv-tile-glint)]", toneBg[app.tone], className)}><Icon className="size-[18px] stroke-[1.75] text-[var(--hv-tile-fg)]" /></span>;
}

/** The module's own colour: what its soft tile is tinted from (the drawer and Home favorites). */
const tileColour = (app: Pick<DockApp, "tone" | "drawer">) => app.drawer ? `var(--hv-drawer-${app.drawer})` : `var(--hv-tile-${app.tone})`;

function subscribe(listener: () => void) {
  window.addEventListener(PHONE_MEMORY_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => { window.removeEventListener(PHONE_MEMORY_EVENT, listener); window.removeEventListener("storage", listener); };
}

/**
 * The phone dock (founder's navigation reference, 19 Dec 2026): three fixed destinations and a fourth button that shows the last tool opened and expands
 * the app grid inside the dock, plus a separate round + button. The grid's Edit mode pins apps to Home favorites. Ministry and personal modes draw the same
 * dock; the page passes what each can open (the compact navigation model, `resolveCompactPhone`), so nothing here knows about permissions. Phones only.
 */
export function PhoneAppDock({ mode, user, pathname, fixed, apps, pinned, onPinnedChange, tiled = false, create }: {
  mode: DockMode; user: string; pathname: string; fixed: DockApp[]; apps: DockApp[]; pinned: readonly string[]; onPinnedChange: (ids: string[]) => void; /** The ministry grid draws the twelve tiles. */ tiled?: boolean; create: ReactNode;
}) {
  const t = useTranslations("ComponentsAppShell");
  // Scrolling down slides the dock away and scrolling up brings it back (founder, 12 Dec 2026; scroll-chrome.ts); a new page starts with it shown.
  useScrollChrome();
  useEffect(() => { resetScrollChrome(); }, [pathname]);
  // The grid is open for the page it was opened on: moving to another page closes it without an effect.
  const [session, setSession] = useState<{ path: string; edit: boolean } | null>(null);
  const expanded = session?.path === pathname, editing = expanded && session.edit;
  const lastId = useSyncExternalStore(subscribe, useCallback(() => readLastTool(user, mode), [user, mode]), () => null);
  const current = apps.find((app) => app.active) ?? apps.find((app) => app.id === lastId) ?? null;
  // With no tool opened yet the fourth slot shows the reference's default: the open book in the personal app, the grid in a ministry.
  const CurrentIcon = (current && mode === "ministry" ? ministryToolIcons[current.id] : undefined) ?? current?.icon ?? (mode === "personal" ? BibleIcon : GridIcon);
  // The drawer stays drawn while it slides away, and turns back from wherever it is if it is opened again.
  const [present, setPresent] = useState(false);
  if (expanded && !present) setPresent(true);
  useEffect(() => {
    if (expanded || !present) return;
    // A transition that never ends (a hidden tab) must not leave the closed drawer behind.
    const gone = setTimeout(() => setPresent(false), 600);
    return () => clearTimeout(gone);
  }, [expanded, present]);
  const byKeyboard = useRef(false);
  const toggle = (event?: React.MouseEvent) => { navigator.vibrate?.(8); byKeyboard.current = event?.detail === 0; setSession(expanded ? null : { path: pathname, edit: false }); };
  // Swipe down to close, as every sheet does (ui/sheet-swipe.ts): the drawer follows the finger and springs back when let go early.
  const { ref: swipeRef } = useSheetSwipe(expanded, () => { navigator.vibrate?.(8); setSession(null); });
  const drawer = useRef<HTMLDivElement | null>(null);
  const keepDrawer = useCallback((node: HTMLDivElement | null) => { drawer.current = node; swipeRef(node); }, [swipeRef]);
  // Where a finger left it is where it slides away from.
  useLayoutEffect(() => { if (!expanded && drawer.current) drawer.current.style.transform = ""; }, [expanded]);
  // Back (browser or Android) closes the grid before it leaves the page.
  useBackLayer({ open: expanded, onOpenChange: (next) => { if (!next) setSession(null); } });
  // The open grid is modal: the page behind it is inert, focus moves into it, Escape closes it from anywhere and focus returns to the tools button.
  const panel = useRef<HTMLDivElement>(null), row = useRef<HTMLElement>(null);
  useDockMotion("app", panel, row);
  const root = useRef<HTMLDivElement>(null), tools = useRef<HTMLButtonElement>(null), edit = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!expanded) return;
    const inerted: HTMLElement[] = [];
    for (let el: HTMLElement | null = root.current; el && el !== document.body; el = el.parentElement)
      for (const sibling of el.parentElement?.children ?? []) if (sibling !== el && sibling instanceof HTMLElement && !sibling.inert && !sibling.hasAttribute("data-app-shade") && !sibling.matches("section[aria-live]")) { sibling.inert = true; inerted.push(sibling); }
    const toolsButton = tools.current;
    (byKeyboard.current ? edit.current : drawer.current)?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); setSession(null); } };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); for (const el of inerted) el.inert = false; toolsButton?.focus(); };
  }, [expanded]);
  const name = (app: { label: string }) => t(`phoneApps.${app.label}` as never);
  // The grid: the ministry's twelve tiles over the tools this person can open; the personal app's tools as they are.
  const cells = tiled
    ? drawerTiles(apps).map((tile) => ({ ...tile, label: tile.id as string, tone: "slate" as PhoneTone, drawer: tile.id }))
    : apps.filter((app) => !app.offGrid).map((app) => ({ ...app, pin: app.pinnable ? app.id : null, tools: [app.id] }));
  const title = mode === "ministry" ? t("phoneAppsMinistry") : t("phoneAppsPersonal");
  const pin = (id: string) => onPinnedChange(pinned.includes(id) ? pinned.filter((value) => value !== id) : [...pinned, id]);
  return <>
    {expanded && <div data-app-shade="" aria-hidden="true" onClick={toggle} className="fixed inset-0 z-30 bg-[var(--hv-shade)] backdrop-blur-[3px] lg:hidden" />}
    {!expanded && <div aria-hidden="true" data-phone-dock-fade="" className={cn("fixed inset-x-0 bottom-0 z-30 lg:hidden", dockFadeClass)} />}
    <div ref={root} data-phone-dock="" data-app-dock={mode} data-unified-dock=""
      className={dockRootClass}>
      {present && <div ref={keepDrawer} data-app-drawer="" data-expanded={expanded ? "" : undefined} data-closed={expanded ? undefined : ""} inert={!expanded} tabIndex={-1}
        onTransitionEnd={(event) => { if (event.target === event.currentTarget && !expanded) setPresent(false); }}
        className="@container pointer-events-auto absolute inset-x-[calc(8px+env(safe-area-inset-left))] bottom-full mb-1.5 overflow-hidden rounded-[28px] border border-[var(--hv-dock-line)] bg-[var(--hv-dock-open)] shadow-[var(--hv-dock-shadow)] outline-none">
          <div data-sheet-grip="" className="flex items-center justify-between px-[15px] pt-1.5 text-xs text-[var(--hv-count)]">
            <span>{editing ? t("phoneAppsEditHint") : title}</span>
            <button ref={edit} type="button" data-app-edit="" onClick={() => setSession({ path: pathname, edit: !editing })} className="relative flex min-h-11 items-center rounded-full px-2 text-xs font-medium text-[var(--hv-accent-text)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{editing ? t("phoneAppsDone") : t("phoneAppsEdit")}</button>
          </div>
          <ul data-app-grid="" aria-label={title} className="grid max-h-[calc(100dvh-180px)] grid-cols-4 gap-x-0.5 gap-y-[16px] overflow-y-auto px-[9px] pt-1 pb-4 [mask-image:linear-gradient(black_calc(100%-16px),transparent)] @max-[15rem]:grid-cols-3">
            {cells.map((cell) => {
              const on = editing && cell.pin !== null && pinned.includes(cell.pin);
              const selected = !editing && current !== null && cell.tools.includes(current.id);
              // The founder's "Soft tinted" tile (31 December 2026): the module's colour very lightly behind a deeper glyph of the same colour; no card,
              // shadow, border or gradient. The personal app's tools are drawn the same way.
              const Icon = cell.icon;
              const colour = tileColour(cell);
              const slot = <span className="relative grid size-[52px] place-items-center rounded-[14px]">
                <span aria-hidden="true" data-app-icon={cell.id} data-chosen={on || selected ? "" : undefined} style={{ "--tile": colour } as React.CSSProperties} className="hv-soft-tile grid size-full place-items-center rounded-[14px]"><Icon className="size-[26px] stroke-[1.75]" /></span>
                {on && <span aria-hidden="true" className="absolute -top-[5px] -right-[5px] grid size-[17px] place-items-center rounded-full bg-[var(--hv-blue)] text-primary-foreground"><Check className="size-3 stroke-[3]" /></span>}
              </span>;
              const cls = cn("text-[var(--hv-tab-active)] flex min-h-11 w-full min-w-0 flex-col items-center gap-1.5 rounded-xl text-xs tracking-[-0.45px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-45");
              const text = name(cell);
              // A name is never broken inside a word: with large text there are three columns, and the size gives way before a word does.
              const label = <span data-app-label="" className={cn("text-center text-[min(0.75rem,4cqw)] leading-tight @max-[15rem]:text-[min(0.75rem,4.4cqw)]", text.includes(" ") ? "line-clamp-2 max-w-full" : "whitespace-nowrap")}>{text}</span>;
              return <li key={cell.id} className="flex justify-center">
                {editing
                  ? <button type="button" disabled={cell.href === null || cell.pin === null} aria-pressed={on} aria-label={t(on ? "phoneAppsPinned" : "phoneAppsNotPinned", { app: text })} onClick={() => pin(cell.pin!)} className={cls}>{slot}{label}</button>
                  : cell.href === null
                    ? <button type="button" disabled aria-label={t("phoneAppsComingSoon", { app: text })} className={cls}>{slot}{label}</button>
                    : <Link href={cell.href} prefetch={false} aria-label={text} aria-current={cell.active ? "page" : undefined} onClick={() => setSession(null)} className={cls}>{slot}{label}</Link>}
              </li>;
            })}
          </ul>
      </div>}
      <div ref={panel} data-app-dock-panel="" data-phone-tabs-slot="" className={cn(dockPanelClass, "rounded-[31px]", expanded ? "bg-[var(--hv-dock-open)]" : "bg-[var(--hv-dock)]")}>
        <GlassRim />
        <nav ref={row} aria-label={t("phoneMenu")} data-phone-tabs="" className={dockRowClass}>
          <GlassSelection scrub onIntent={onDockIntent} items="[data-dock-chosen]" remember="dock" className={dockSelectionClass} />
          {fixed.map((app) => {
            const Icon = app.icon, cls = dockTabClass(app.active && !expanded);
            const body = <><Icon aria-hidden="true" className="size-[23px] stroke-[1.75]" />{app.unread && <span data-unread-dot="" aria-hidden="true" className={dockDotClass} />}</>;
            return app.href === null
              ? <button key={app.id} type="button" disabled aria-label={t("phoneAppsComingSoon", { app: name(app) })} className={cls}>{body}</button>
              : <Link key={app.id} href={app.href} prefetch={false} aria-label={name(app)} aria-current={app.active ? "page" : undefined} data-phone-tab={app.id} data-dock-chosen={app.active && !expanded ? "" : undefined} className={cls}>{body}</Link>;
          })}
          <EarlyTap><button ref={tools} type="button" aria-label={t("phoneAppsOpen")} aria-expanded={expanded} data-app-tools="" data-dock-chosen={current?.active || expanded ? "" : undefined} onClick={toggle}
            className={cn("relative flex h-full min-w-0 flex-[1.3] items-center justify-center gap-[4px] rounded-[25px] text-[var(--hv-dock-icon)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              (current?.active || expanded) && dockChosenClass)}>
            <CurrentIcon aria-hidden="true" className="size-[27px] stroke-[1.75]" />{expanded ? <ArrowUpIcon className="size-[16px]" /> : <ArrowDownIcon className="size-[16px]" />}
          </button></EarlyTap>
        </nav>
      </div>
      <div className="pointer-events-auto">{create}</div>
    </div>
  </>;
}

/** The round + beside the dock: the dock's own button, opening the create sheet it is given (the existing create menu until the universal sheet lands). */
export const dockPlusClass = "relative grid size-[58px] shrink-0 place-items-center rounded-full border border-[var(--hv-dock-line)] bg-[var(--hv-dock-plus)] text-[var(--hv-tab-active)] shadow-[var(--hv-dock-shadow)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
