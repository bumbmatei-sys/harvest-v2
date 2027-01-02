"use client";
import { EarlyTap } from "@/components/early-tap";
import { useBackLayer } from "@/hooks/use-back-layer";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight, Check, Plus } from "lucide-react";
import { ArrowDownIcon, ArrowUpIcon, BibleIcon, GridIcon } from "@/lib/phone-icons";
import { cn } from "@/lib/utils";
import { GlassSelection } from "@/components/ui/glass-selection";
import { GlassRim } from "@/components/ui/glass-rim";
import { resetScrollChrome, useScrollChrome } from "./scroll-chrome";
import { dockChosenClass, dockDotClass, dockFadeClass, dockPanelClass, dockRootClass, dockRowClass, dockSelectionClass, dockTabClass } from "./dock-look";
import { useDockMotion } from "./dock-motion";
import { PHONE_MEMORY_EVENT, readLastTool, type DockMode } from "@/lib/phone-memory";
import { drawerOrder, drawerTiles, movedTile, type PhoneApp, type PhoneTone } from "@/lib/phone-apps";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "./phone-sheet";

export type DockApp = PhoneApp & { unread?: boolean };

const toneBg: Record<PhoneTone, string> = {
  blue: "bg-[var(--hv-tile-blue)]", violet: "bg-[var(--hv-tile-violet)]", rose: "bg-[var(--hv-tile-rose)]", teal: "bg-[var(--hv-tile-teal)]",
  orange: "bg-[var(--hv-tile-orange)]", gold: "bg-[var(--hv-tile-gold)]", slate: "bg-[var(--hv-tile-slate)]", green: "bg-[var(--hv-tile-green)]",
  fuchsia: "bg-[var(--hv-tile-fuchsia)]", sky: "bg-[var(--hv-tile-sky)]", lime: "bg-[var(--hv-tile-lime)]", indigo: "bg-[var(--hv-tile-indigo)]",
};
/** The coloured app tile (36px in the grid, 32px elsewhere): the same tile everywhere an app is drawn. */
export function AppTile({ app, className }: { app: Pick<DockApp, "icon" | "tone">; className?: string }) {
  const Icon = app.icon;
  return <span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-[9px] text-[var(--hv-tile-fg)] shadow-[inset_0_1px_1px_var(--hv-tile-glint)]", toneBg[app.tone], className)}><Icon className="size-[18px] stroke-[1.75] text-[var(--hv-tile-fg)]" /></span>;
}

const headerText = "relative flex min-h-11 items-center px-1 text-xs font-medium text-[var(--hv-accent-text)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const headerIcon = "relative flex size-11 items-center justify-center rounded-full text-[var(--hv-tab-active)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-40";

function subscribe(listener: () => void) {
  window.addEventListener(PHONE_MEMORY_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => { window.removeEventListener(PHONE_MEMORY_EVENT, listener); window.removeEventListener("storage", listener); };
}

/** One cell of the ministry grid while its order is being edited: dragged with a finger, a mouse or the keyboard. */
function SortableCell({ id, children }: { id: string; children: (handle: React.ButtonHTMLAttributes<HTMLButtonElement> & { ref: (node: HTMLElement | null) => void }) => ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn("flex justify-center", isDragging && "relative z-10 opacity-80")}>
    {children({ ...attributes, ...listeners, ref: setActivatorNodeRef })}
  </li>;
}

/**
 * The phone dock (founder's navigation reference, 19 Dec 2026): three fixed destinations and a fourth button that shows the last tool opened and expands
 * the app grid inside the dock, plus a separate round + button. The grid's Edit mode pins apps to Home favorites. Ministry and personal modes draw the same
 * dock; the page passes what each can open (the compact navigation model, `resolveCompactPhone`), so nothing here knows about permissions. Phones only.
 */
export function PhoneAppDock({ mode, user, pathname, fixed, apps, pinned, onPinnedChange, order = null, onOrderChange, create }: {
  mode: DockMode; user: string; pathname: string; fixed: DockApp[]; apps: DockApp[]; pinned: readonly string[]; onPinnedChange: (ids: string[]) => void; create: ReactNode;
  /** The ministry drawer's saved tile order (null: the founder's) and its save; the personal grid keeps its own order. */ order?: readonly string[] | null; onOrderChange?: (ids: string[]) => void;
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
  const CurrentIcon = current?.icon ?? (mode === "personal" ? BibleIcon : GridIcon);
  const toggle = () => setSession(expanded ? null : { path: pathname, edit: false });
  // Back (browser or Android) closes the grid before it leaves the page.
  useBackLayer({ open: expanded, onOpenChange: (next) => { if (!next) setSession(null); } });
  // The open grid is modal: the page behind it is inert, focus moves into it, Escape closes it from anywhere and focus returns to the tools button.
  // Edit in a ministry: the tile chosen to be moved with the buttons, and the sheet of Home favorites.
  const [chosen, setChosen] = useState<string | null>(null), [favorites, setFavorites] = useState(false);
  const busy = useRef({ dragging: false, sheet: false });
  useEffect(() => { busy.current.sheet = favorites; }, [favorites]);
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const dragId = useId();
  const panel = useRef<HTMLDivElement>(null), row = useRef<HTMLElement>(null);
  useDockMotion("app", panel, row);
  const root = useRef<HTMLDivElement>(null), tools = useRef<HTMLButtonElement>(null), edit = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!expanded) return;
    const inerted: HTMLElement[] = [];
    for (let el: HTMLElement | null = root.current; el && el !== document.body; el = el.parentElement)
      for (const sibling of el.parentElement?.children ?? []) if (sibling !== el && sibling instanceof HTMLElement && !sibling.inert && !sibling.hasAttribute("data-app-shade") && !sibling.matches("section[aria-live]")) { sibling.inert = true; inerted.push(sibling); }
    const toolsButton = tools.current;
    edit.current?.focus();
    const key = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy.current.dragging && !busy.current.sheet && !event.defaultPrevented) { event.preventDefault(); setSession(null); } };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); for (const el of inerted) el.inert = false; toolsButton?.focus(); };
  }, [expanded]);
  const name = (app: { label: string }) => t(`phoneApps.${app.label}` as never);
  // The grid: the ministry's twelve tiles over the tools this person can open; the personal app's tools as they are.
  const tiles = mode === "ministry" ? drawerTiles(apps) : [];
  const cells = mode === "ministry"
    ? drawerOrder(order).flatMap((id) => tiles.filter((tile) => tile.id === id)).map((tile) => ({ ...tile, label: tile.id as string, tone: "slate" as PhoneTone }))
    : apps.filter((app) => !app.offGrid).map((app) => ({ ...app, pin: app.pinnable ? app.id : null, tools: [app.id] }));
  const title = mode === "ministry" ? t("phoneAppsMinistry") : t("phoneAppsPersonal");
  const pin = (id: string) => onPinnedChange(pinned.includes(id) ? pinned.filter((value) => value !== id) : [...pinned, id]);
  const arranging = editing && mode === "ministry";
  const move = (id: string, over: string | undefined) => { if (over && over !== id) onOrderChange?.(movedTile(order, id, over)); };
  const at = cells.findIndex((cell) => cell.id === chosen), picked = arranging && at >= 0 ? cells[at] : null;
  const dragged = ({ active, over }: DragEndEvent) => { busy.current.dragging = false; move(String(active.id), over ? String(over.id) : undefined); };
  // Home favorites are single tools, not tiles: what is pinned is what is shown on Home.
  const pinnable = [...fixed, ...apps].filter((app) => app.pinnable && app.href !== null && !app.offGrid);
  return <>
    {expanded && <div data-app-shade="" aria-hidden="true" onClick={toggle} className="fixed inset-0 z-30 bg-[var(--hv-shade)] backdrop-blur-[3px] lg:hidden" />}
    <div aria-hidden="true" data-phone-dock-fade="" className={cn("fixed inset-x-0 bottom-0 z-30 lg:hidden", dockFadeClass)} />
    <div ref={root} data-phone-dock="" data-app-dock={mode} data-unified-dock=""
      className={dockRootClass}>
      <div ref={panel} data-app-dock-panel="" data-phone-tabs-slot="" data-expanded={expanded ? "" : undefined} className={cn(dockPanelClass,
        expanded ? "rounded-t-[24px] rounded-b-[31px] bg-[var(--hv-dock-open)]" : "rounded-[31px] bg-[var(--hv-dock)]")}>
        <GlassRim />
        {expanded && <>
          <div className="flex flex-wrap items-center justify-between gap-x-2 px-[15px] pt-px text-xs text-[var(--hv-count)]">
            <span>{arranging ? picked ? name(picked) : t("phoneAppsOrderHint") : editing ? t("phoneAppsEditHint") : title}</span>
            <div className="ms-auto flex items-center gap-1">
              {picked && <>
                <button type="button" data-app-earlier="" disabled={at === 0} aria-label={t("phoneAppsMoveEarlier", { app: name(picked) })} onClick={() => move(picked.id, cells[at - 1]?.id)} className={headerIcon}><ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" /></button>
                <button type="button" data-app-later="" disabled={at === cells.length - 1} aria-label={t("phoneAppsMoveLater", { app: name(picked) })} onClick={() => move(picked.id, cells[at + 1]?.id)} className={headerIcon}><ArrowRight aria-hidden="true" className="size-4 rtl:rotate-180" /></button>
              </>}
              <button ref={edit} type="button" data-app-edit="" onClick={() => { setChosen(null); setSession({ path: pathname, edit: !editing }); }} className={headerText}>{editing ? t("phoneAppsDone") : t("phoneAppsEdit")}</button>
            </div>
            {arranging && <button type="button" data-app-favorites="" onClick={() => setFavorites(true)} className={cn(headerText, "w-full justify-start")}>{t("phoneAppsHomeFavorites")}</button>}
          </div>
          <DndContext id={dragId} sensors={sensors} collisionDetection={closestCenter} onDragStart={({ active }) => { busy.current.dragging = true; setChosen(String(active.id)); }} onDragCancel={() => { busy.current.dragging = false; }} onDragEnd={dragged}>
          <SortableContext items={cells.map((cell) => cell.id)} strategy={rectSortingStrategy}>
          <ul data-app-grid="" aria-label={title} className={cn("grid max-h-[66dvh] overflow-y-auto pt-1", mode === "ministry"
            // Four tiles in a row; with large text, as many as their names fit.
            ? "grid-cols-[repeat(auto-fill,minmax(max(23%,min(3.9rem,45%)),1fr))] gap-x-0.5 gap-y-1.5 px-[9px] pb-[9px]" : "grid-cols-4 gap-x-0.5 gap-y-3 px-1 pb-[13px]")}>
            {cells.map((cell) => {
              const on = editing && !arranging && cell.pin !== null && pinned.includes(cell.pin);
              const selected = arranging ? chosen === cell.id : !editing && current !== null && cell.tools.includes(current.id);
              // A ministry tile is the founder's flat coloured square with a white line glyph (30 Dec 2026), no card behind it.
              const flat = mode === "ministry";
              const Icon = cell.icon;
              const slot = <span className={cn("relative grid place-items-center", flat ? "size-[52px] rounded-[14px]" : "h-[56px] w-[58px] rounded-2xl bg-[var(--hv-slot)]",
                (on || selected) && "outline-[1.5px] outline-[var(--hv-tab-active)]", flat && (on || selected) && "outline-[2.5px] outline-offset-2")}>
                {flat
                  ? <span aria-hidden="true" data-app-icon={cell.id} style={{ background: `var(--hv-drawer-${cell.id})` }} className="grid size-full place-items-center rounded-[14px] text-[var(--hv-tile-fg)]"><Icon className="size-[26px] stroke-[1.75]" /></span>
                  : <AppTile app={cell} className="size-9 rounded-[10px] [&_svg]:size-5" />}
                {on && <span aria-hidden="true" className="absolute -top-[5px] -right-[5px] grid size-[17px] place-items-center rounded-full bg-[var(--hv-blue)] text-primary-foreground"><Check className="size-3 stroke-[3]" /></span>}
              </span>;
              const cls = cn(flat ? "text-[var(--hv-tab-active)]" : "text-[var(--hv-tab)]", "flex min-h-11 min-w-0 max-w-full flex-col items-center gap-1.5 rounded-xl text-xs tracking-[-0.45px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-45");
              const text = name(cell);
              // A one-word name may run a little past its cell (never cut); a name with a space takes a second line.
              const label = <span data-app-label="" className={cn("text-center leading-tight", flat ? "max-w-[calc(100%+8px)] hyphens-auto [overflow-wrap:anywhere]" : text.includes(" ") ? "line-clamp-2 max-w-full" : "whitespace-nowrap")}>{text}</span>;
              if (arranging) return <SortableCell key={cell.id} id={cell.id}>{(handle) =>
                <button type="button" {...handle} data-app-arrange={cell.id} aria-pressed={selected} onClick={() => setChosen(chosen === cell.id ? null : cell.id)} className={cn(cls, "touch-manipulation select-none")}>{slot}{label}</button>}</SortableCell>;
              return <li key={cell.id} className="flex justify-center">
                {editing
                  ? <button type="button" disabled={cell.href === null || cell.pin === null} aria-pressed={on} aria-label={t(on ? "phoneAppsPinned" : "phoneAppsNotPinned", { app: text })} onClick={() => pin(cell.pin!)} className={cls}>{slot}{label}</button>
                  : cell.href === null
                    ? <button type="button" disabled aria-label={t("phoneAppsComingSoon", { app: text })} className={cls}>{slot}{label}</button>
                    : <Link href={cell.href} prefetch={false} aria-label={text} aria-current={cell.active ? "page" : undefined} onClick={() => setSession(null)} className={cls}>{slot}{label}</Link>}
              </li>;
            })}
          </ul>
          </SortableContext>
          </DndContext>
        </>}
        <nav ref={row} aria-label={t("phoneMenu")} data-phone-tabs="" className={dockRowClass}>
          <GlassSelection scrub items="[data-dock-chosen]" remember="dock" className={dockSelectionClass} />
          {fixed.map((app) => {
            const Icon = app.icon, cls = dockTabClass(app.active && !expanded);
            const body = <><Icon aria-hidden="true" className="size-[23px] stroke-[1.75]" />{app.unread && <span data-unread-dot="" aria-hidden="true" className={dockDotClass} />}</>;
            return app.href === null
              ? <button key={app.id} type="button" disabled aria-label={t("phoneAppsComingSoon", { app: name(app) })} className={cls}>{body}</button>
              : <Link key={app.id} href={app.href} prefetch={false} aria-label={name(app)} aria-current={app.active ? "page" : undefined} data-phone-tab={app.id} data-dock-chosen={app.active && !expanded ? "" : undefined} className={cls}>{body}</Link>;
          })}
          <EarlyTap><button ref={tools} type="button" aria-label={t("phoneAppsOpen")} aria-expanded={expanded} data-app-tools="" data-dock-chosen={current?.active || expanded ? "" : undefined} onClick={toggle}
            className={cn("relative flex h-full min-w-0 flex-[1.3] items-center justify-center gap-1 rounded-[25px] text-[var(--hv-dock-icon)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              (current?.active || expanded) && dockChosenClass)}>
            <CurrentIcon aria-hidden="true" className="size-[27px] stroke-[1.75]" />{expanded ? <ArrowUpIcon className="size-4" /> : <ArrowDownIcon className="size-4" />}
          </button></EarlyTap>
        </nav>
      </div>
      <div className="pointer-events-auto">{create}</div>
    </div>
    {mode === "ministry" && <PhoneSheet open={favorites} onOpenChange={setFavorites}>
      <PhoneSheetContent title={t("phoneAppsHomeFavorites")} closeLabel={t("phoneBack")} data-app-favorites-sheet="">
        {pinnable.map((app) => { const on = pinned.includes(app.id); return <button key={app.id} type="button" role="checkbox" aria-checked={on} onClick={() => pin(app.id)} className={phoneSheetOption}>
          <AppTile app={app} /><span className="flex-1 text-start">{name(app)}</span>
          {on ? <Check aria-hidden="true" className="ms-auto text-[var(--hv-blue)]" /> : <Plus aria-hidden="true" className="ms-auto text-muted-foreground" />}</button>; })}
      </PhoneSheetContent>
    </PhoneSheet>}
  </>;
}

/** The round + beside the dock: the dock's own button, opening the create sheet it is given (the existing create menu until the universal sheet lands). */
export const dockPlusClass = "relative grid size-[58px] shrink-0 place-items-center rounded-full border border-[var(--hv-dock-line)] bg-[var(--hv-dock-plus)] text-[var(--hv-tab-active)] shadow-[var(--hv-dock-shadow)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
