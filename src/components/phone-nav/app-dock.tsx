"use client";
import { EarlyTap } from "@/components/early-tap";
import { useBackLayer } from "@/hooks/use-back-layer";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { ArrowDownIcon, ArrowUpIcon, BibleIcon, GridIcon } from "@/lib/phone-icons";
import { cn } from "@/lib/utils";
import { GlassSelection } from "@/components/ui/glass-selection";
import { GlassRim } from "@/components/ui/glass-rim";
import { resetScrollChrome, useScrollChrome } from "./scroll-chrome";
import { dockChosenClass, dockDotClass, dockFadeClass, dockPanelClass, dockRootClass, dockRowClass, dockSelectionClass, dockTabClass } from "./dock-look";
import { useDockMotion } from "./dock-motion";
import { AppIconArt, appIconId } from "./app-icon";
import { TILE_MASK } from "./tile-shape";
import { PHONE_MEMORY_EVENT, readLastTool, type DockMode } from "@/lib/phone-memory";
import type { PhoneApp, PhoneTone } from "@/lib/phone-apps";

export type DockApp = PhoneApp & { unread?: boolean };

const toneBg: Record<PhoneTone, string> = {
  blue: "bg-[var(--hv-tile-blue)]", violet: "bg-[var(--hv-tile-violet)]", rose: "bg-[var(--hv-tile-rose)]", teal: "bg-[var(--hv-tile-teal)]",
  orange: "bg-[var(--hv-tile-orange)]", gold: "bg-[var(--hv-tile-gold)]", slate: "bg-[var(--hv-tile-slate)]", green: "bg-[var(--hv-tile-green)]",
  fuchsia: "bg-[var(--hv-tile-fuchsia)]", sky: "bg-[var(--hv-tile-sky)]", lime: "bg-[var(--hv-tile-lime)]", indigo: "bg-[var(--hv-tile-indigo)]",
};
/** The coloured app tile (28px in the grid, 32px elsewhere): the same tile everywhere an app is drawn. */
export function AppTile({ app, className }: { app: Pick<DockApp, "icon" | "tone"> & { id?: string }; className?: string }) {
  const Icon = app.icon;
  // An app has one icon wherever it is drawn; a row's own mark (no app id) stays the plain tile.
  if (appIconId(app.id)) return <AppIconArt id={app.id!} className={cn("size-8", className)} />;
  return <span aria-hidden="true" data-app-tile="" style={{ "--tile": `var(--hv-tile-${app.tone})`, "--tile-shape": TILE_MASK } as CSSProperties} className={cn("grid size-8 shrink-0 place-items-center text-[var(--tile)]", toneBg[app.tone], className)}><Icon className="size-[20px] stroke-[2.25]" /></span>;
}

/** DRAWING ONLY: the Browser tile another branch adds, and Booking (today wrongly called More) under its own name. Removed before any merge. */
const draftExtra: DockApp[] = (["browser"] as const).map((id) => ({ id, label: id, icon: GridIcon, tone: "indigo", href: "#", active: false, pinnable: false }));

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
export function PhoneAppDock({ mode, user, pathname, fixed, apps, pinned, onPinnedChange, create }: {
  mode: DockMode; user: string; pathname: string; fixed: DockApp[]; apps: DockApp[]; pinned: readonly string[]; onPinnedChange: (ids: string[]) => void; create: ReactNode;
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
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); setSession(null); } };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); for (const el of inerted) el.inert = false; toolsButton?.focus(); };
  }, [expanded]);
  const name = (app: DockApp) => t(`phoneApps.${app.label}` as never);
  const title = mode === "ministry" ? t("phoneAppsMinistry") : t("phoneAppsPersonal");
  const pin = (id: string) => onPinnedChange(pinned.includes(id) ? pinned.filter((value) => value !== id) : [...pinned, id]);
  return <>
    {expanded && <div data-app-shade="" aria-hidden="true" onClick={toggle} className="fixed inset-0 z-30 bg-[var(--hv-shade)] backdrop-blur-[3px] lg:hidden" />}
    <div aria-hidden="true" data-phone-dock-fade="" className={cn("fixed inset-x-0 bottom-0 z-30 lg:hidden", dockFadeClass)} />
    <div ref={root} data-phone-dock="" data-app-dock={mode} data-unified-dock=""
      className={dockRootClass}>
      <div ref={panel} data-app-dock-panel="" data-phone-tabs-slot="" data-expanded={expanded ? "" : undefined} className={cn(dockPanelClass,
        expanded ? "rounded-t-[24px] rounded-b-[31px] bg-[var(--hv-dock-open)]" : "rounded-[31px] bg-[var(--hv-dock)]")}>
        <GlassRim />
        {expanded && <>
          <div className="flex items-center justify-between px-[15px] pt-px text-xs text-[var(--hv-count)]">
            <span>{editing ? t("phoneAppsEditHint") : title}</span>
            <button ref={edit} type="button" data-app-edit="" onClick={() => setSession({ path: pathname, edit: !editing })} className="relative flex min-h-11 items-center px-1 text-xs font-medium text-[var(--hv-accent-text)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{editing ? t("phoneAppsDone") : t("phoneAppsEdit")}</button>
          </div>
          <ul data-app-grid="" aria-label={title} className="grid max-h-[58dvh] grid-cols-4 gap-x-0.5 gap-y-4 overflow-y-auto px-1 pt-2 pb-[13px]">
            {[...apps.filter((app) => !app.offGrid), ...(mode === "ministry" ? draftExtra : [])].map((app) => app.id === "more" ? { ...app, id: "booking", label: "booking", tone: "rose" as const } : app).map((app) => {
              const on = editing && pinned.includes(app.id), selected = !editing && (current?.id === app.id);
              const slot = <span className={cn("relative grid size-[60px] place-items-center rounded-[22px]", selected && "outline-[2.5px] outline-offset-2 outline-[var(--hv-tab-active)]", on && "outline-[2.5px] outline-offset-2 outline-[var(--hv-blue)]")}>
                <AppTile app={app} className="size-[60px]" />
                {on && <span aria-hidden="true" className="absolute -top-[6px] -right-[6px] grid size-5 place-items-center rounded-full border-2 border-[var(--hv-dock-open)] bg-[var(--hv-blue)] text-primary-foreground"><Check className="size-3 stroke-[3]" /></span>}
              </span>;
              const cls = "flex min-h-11 min-w-0 flex-col items-center gap-1.5 rounded-xl text-xs tracking-[-0.45px] text-[var(--hv-tab)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-45";
              // A one-word name may run a little past its cell (never cut); a name with a space takes a second line.
              const label = <span data-app-label="" className={cn("text-center leading-tight", selected && "font-semibold text-[var(--hv-tab-active)]", name(app).includes(" ") ? "line-clamp-2 max-w-full" : "whitespace-nowrap")}>{name(app)}</span>;
              return <li key={app.id} className="flex justify-center">
                {editing
                  ? <button type="button" disabled={app.href === null || !app.pinnable} aria-pressed={on} aria-label={t(on ? "phoneAppsPinned" : "phoneAppsNotPinned", { app: name(app) })} onClick={() => pin(app.id)} className={cls}>{slot}{label}</button>
                  : app.href === null
                    ? <button type="button" disabled aria-label={t("phoneAppsComingSoon", { app: name(app) })} className={cls}>{slot}{label}</button>
                    : <Link href={app.href} prefetch={false} aria-label={name(app)} aria-current={app.active ? "page" : undefined} onClick={() => setSession(null)} className={cls}>{slot}{label}</Link>}
              </li>;
            })}
          </ul>
        </>}
        <nav ref={row} aria-label={t("phoneMenu")} data-phone-tabs="" className={dockRowClass}>
          <GlassSelection items="[data-dock-chosen]" remember="dock" className={dockSelectionClass} />
          {fixed.map((app) => {
            const Icon = app.icon, cls = dockTabClass(app.active && !expanded);
            const body = <><Icon aria-hidden="true" className="size-[23px] stroke-[1.75]" />{app.unread && <span data-unread-dot="" aria-hidden="true" className={dockDotClass} />}</>;
            return app.href === null
              ? <button key={app.id} type="button" disabled aria-label={t("phoneAppsComingSoon", { app: name(app) })} className={cls}>{body}</button>
              : <Link key={app.id} href={app.href} prefetch={false} aria-label={name(app)} aria-current={app.active ? "page" : undefined} data-phone-tab={app.id} data-dock-chosen={app.active && !expanded ? "" : undefined} className={cls}>{body}</Link>;
          })}
          <EarlyTap><button ref={tools} type="button" aria-label={t("phoneAppsOpen")} aria-expanded={expanded} data-app-tools="" data-dock-chosen={current?.active || expanded ? "" : undefined} onClick={toggle}
            className={cn("relative flex h-full min-w-0 flex-1 items-center justify-center gap-[3px] rounded-[25px] text-[var(--hv-dock-icon)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              (current?.active || expanded) && dockChosenClass)}>
            <CurrentIcon aria-hidden="true" className="size-[22px] stroke-[1.75]" />{expanded ? <ArrowUpIcon className="size-[13px]" /> : <ArrowDownIcon className="size-[13px]" />}
          </button></EarlyTap>
        </nav>
      </div>
      <div className="pointer-events-auto">{create}</div>
    </div>
  </>;
}

/** The round + beside the dock: the dock's own button, opening the create sheet it is given (the existing create menu until the universal sheet lands). */
export const dockPlusClass = "relative grid size-[58px] shrink-0 place-items-center rounded-full border border-[var(--hv-dock-line)] bg-[var(--hv-dock-plus)] text-[var(--hv-tab-active)] shadow-[var(--hv-dock-shadow)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
