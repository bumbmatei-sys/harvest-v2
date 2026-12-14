"use client";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PhoneTab } from "@/lib/navigation";
import { HOLD_MS, decideTabRelease, lockAxis, onBar, pressOnOpenMenu, releaseVelocity, tabIndexAt, type Sample, type TabSpan } from "@/lib/tab-bar-gesture";

/**
 * Bottom bar press-and-slide (interaction only, on the approved toggle6 tab bar and its hold menu; rules in src/lib/tab-bar-gesture.ts).
 * Native listeners on the bar, bound once; every move writes through refs. React state changes only when the tab under the finger changes
 * (the selection pill and which tab's menu shows), never per frame. Nothing navigates until the finger is lifted.
 *
 * Vertical scrolling is untouched: the bar keeps `touch-action: pan-y`, and a press that moves up or down before a hold is given back to the
 * browser. Only after a hold (a menu is open) or a sideways slide does the bar cancel touch moves, so the finger can slide up onto the menu.
 * The menu items are highlighted by focusing them (Radix highlights the focused item), so a screen reader hears the same item.
 * The bar owns its menus: a press on a tab is not a tap outside the open menu (tab-bar.tsx keeps Radix from closing it). Pressing the tab whose
 * menu was left open picks it back up (`resumed`): the menu stays, and the first sideways or upward move carries on as a hold, so a real
 * finger's small drift cannot close it. A press on another tab closes it, and a quick tap closes it and opens the tab, as a tap outside did.
 */
type Press = {
  id: number; x0: number; y0: number; start: number; hovered: number; mode: "pressed" | "slide" | "menu";
  spans: TabSpan[]; barTop: number; samples: Sample[]; timer: number | null; item: string | null; x: number; y: number; captured: boolean;
  /** The press started on the tab whose menu was left open: any move continues the hold instead of a plain swipe or a scroll. */
  resumed: boolean;
};
export type TabBarGesture = {
  attachBar: (node: HTMLElement | null) => void;
  /** The tab whose sections menu is open, or null. */
  openTab: string | null;
  setOpenTab: (id: string | null) => void;
  /** Closes this tab's menu only if it is still the open one (a menu that was just swapped for another must not close the new one). */
  closeTab: (id: string) => void;
  /** The tab the selection pill shows on while a finger slides, and after a release until the new page is open; null: the open tab. */
  preview: string | null;
};

/** A change that has not opened by then (offline, a stalled request) gives the selection back to the open tab. */
const PREVIEW_GIVE_UP_MS = 12_000;
const hasMenu = (tab: PhoneTab | undefined) => (tab?.sections.length ?? 0) > 1;

export function useTabBarGesture(tabs: PhoneTab[]): TabBarGesture {
  const router = useRouter();
  const [bar, setBar] = useState<HTMLElement | null>(null);
  const [openTab, setOpenTabState] = useState<string | null>(null);
  // The preview belongs to the page it was set on: once the address changes (the new page has opened) the real selection shows again, with
  // no effect needed.
  const pathname = usePathname();
  const [previewState, setPreviewState] = useState<{ tab: string; path: string } | null>(null);
  const preview = previewState && previewState.path === pathname ? previewState.tab : null;
  const live = useRef({ tabs, openTab, pathname });
  useLayoutEffect(() => { live.current = { tabs, openTab, pathname }; });
  const press = useRef<Press | null>(null);
  const suppressClickUntil = useRef(0);
  const previewTimer = useRef<number | null>(null);
  const setOpenTab = useCallback((id: string | null) => { live.current.openTab = id; setOpenTabState(id); }, []);
  const closeTab = useCallback((id: string) => { if (live.current.openTab === id) setOpenTab(null); }, [setOpenTab]);
  const setPreview = useCallback((tab: string | null) => { setPreviewState(tab ? { tab, path: live.current.pathname } : null); }, []);

  useEffect(() => {
    if (!bar) return;
    const tabAt = (p: Press) => tabIndexAt(p.x, p.spans);
    const menuElement = (id: string) => document.querySelector<HTMLElement>(`[data-hold-menu="${CSS.escape(id)}"]`);
    const clearTimer = (p: Press) => { if (p.timer !== null) window.clearTimeout(p.timer); p.timer = null; };
    const capture = (p: Press) => {
      if (p.captured) return;
      try { bar.setPointerCapture(p.id); p.captured = true; } catch { /* the pointer is already gone */ }
    };
    /** Opens the hovered tab's menu (or closes the open one when the hovered tab has none) and keeps a hold going. */
    const openMenuFor = (p: Press) => {
      const tab = live.current.tabs[p.hovered];
      p.mode = "menu";
      capture(p);
      setOpenTab(hasMenu(tab) ? tab.id : null);
    };
    const armDwell = (p: Press) => {
      clearTimer(p);
      if (!hasMenu(live.current.tabs[p.hovered])) return;
      p.timer = window.setTimeout(() => { p.timer = null; if (press.current === p) openMenuFor(p); }, HOLD_MS);
    };
    const highlight = (p: Press) => {
      const tabId = live.current.openTab;
      const menu = tabId ? menuElement(tabId) : null;
      const hit = menu ? document.elementFromPoint(p.x, p.y)?.closest<HTMLElement>("[data-hold-item]") ?? null : null;
      const item = hit && menu?.contains(hit) ? hit : null;
      const id = item?.dataset.holdItem ?? null;
      if (id === p.item) return;
      p.item = id;
      if (item) item.focus({ preventScroll: true });
      else if (menu && menu.contains(document.activeElement)) menu.focus({ preventScroll: true });
    };
    const follow = (p: Press) => {
      if (onBar(p.y, p.barTop)) {
        const index = tabAt(p);
        if (index !== p.hovered && index >= 0) {
          p.hovered = index;
          setPreview(live.current.tabs[index]?.id ?? null);
          if (p.mode === "menu") openMenuFor(p);
          else armDwell(p);
        }
      }
      if (p.mode === "menu") highlight(p);
    };
    const end = (p: Press) => {
      clearTimer(p);
      press.current = null;
      if (p.captured) { try { bar.releasePointerCapture(p.id); } catch { /* already released */ } }
    };

    const onDown = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0 || press.current) return;
      const link = (event.target as Element | null)?.closest<HTMLElement>("[data-phone-tab]");
      if (!link || !bar.contains(link)) return;
      const links = Array.from(bar.querySelectorAll<HTMLElement>("[data-phone-tab]"));
      const start = links.indexOf(link);
      if (start < 0) return;
      const spans = links.map((node) => { const rect = node.getBoundingClientRect(); return { left: rect.left, right: rect.right }; });
      const p: Press = { id: event.pointerId, x0: event.clientX, y0: event.clientY, x: event.clientX, y: event.clientY, start, hovered: start, mode: "pressed",
        spans, barTop: bar.getBoundingClientRect().top, samples: [{ t: event.timeStamp, x: event.clientX }], timer: null, item: null, captured: false,
        resumed: false };
      const { tabs: list, openTab: open } = live.current;
      const onOpen = pressOnOpenMenu(open ? list.findIndex((tab) => tab.id === open) : -1, start);
      if (onOpen === "resume") p.resumed = true;
      else if (onOpen === "close") setOpenTab(null);
      press.current = p;
      // The click that follows a slide or a hold comes right after its release, before any new press: a new press must not lose its own tap
      // to the last one's window (a tap soon after letting go of a hold is a normal way to pick a tab).
      suppressClickUntil.current = 0;
      // A selection left from the last tab change must not jump back in the middle of this press.
      if (previewTimer.current) { window.clearTimeout(previewTimer.current); previewTimer.current = null; }
      if (hasMenu(live.current.tabs[start])) p.timer = window.setTimeout(() => { p.timer = null; if (press.current === p) openMenuFor(p); }, HOLD_MS);
    };
    const onMove = (event: PointerEvent) => {
      const p = press.current;
      if (!p || event.pointerId !== p.id) return;
      p.x = event.clientX; p.y = event.clientY;
      p.samples.push({ t: event.timeStamp, x: event.clientX });
      if (p.samples.length > 12) p.samples.shift();
      if (p.mode === "pressed") {
        const axis = lockAxis(p.x - p.x0, p.y - p.y0);
        if (axis === "pending") return;
        if (p.resumed) { clearTimer(p); openMenuFor(p); follow(p); return; }
        if (axis === "vertical") { end(p); return; }
        p.mode = "slide";
        clearTimer(p);
        capture(p);
        // A list kept open by an earlier hold would stay up (a touch dismisses it only at a click, and a slide makes none): a plain swipe
        // closes it, so only the selection moves.
        if (live.current.openTab) setOpenTab(null);
        setPreview(live.current.tabs[p.start]?.id ?? null);
      }
      follow(p);
    };
    const onUp = (event: PointerEvent) => {
      const p = press.current;
      if (!p || event.pointerId !== p.id) return;
      p.x = event.clientX; p.y = event.clientY;
      if (p.mode === "menu") highlight(p);
      const { tabs: list, openTab: open } = live.current;
      const menuTab = open ? list.findIndex((tab) => tab.id === open) : -1;
      const result = decideTabRelease({ mode: p.mode, start: p.start, hovered: p.hovered, count: list.length, dx: p.x - p.x0,
        velocity: releaseVelocity(p.samples), overBar: onBar(p.y, p.barTop), menuTab, item: p.item });
      if (p.mode !== "pressed") suppressClickUntil.current = event.timeStamp + 600;
      end(p);
      const go = (tab: PhoneTab, href: string) => {
        setOpenTab(null);
        if (tab.active && href === window.location.pathname) { setPreview(null); return; }
        setPreview(tab.id);
        if (previewTimer.current) window.clearTimeout(previewTimer.current);
        previewTimer.current = window.setTimeout(() => setPreview(null), PREVIEW_GIVE_UP_MS);
        router.push(href);
      };
      switch (result.kind) {
        case "item": {
          const tab = list[result.tab], section = tab?.sections.find((entry) => entry.id === result.section);
          if (tab && section) go(tab, section.href); else setPreview(null);
          return;
        }
        case "tab": { const tab = list[result.tab]; if (tab) go(tab, tab.href); return; }
        case "close": case "dismiss": setOpenTab(null); setPreview(null); return;
        default: setPreview(null);
      }
    };
    const onCancel = (event: PointerEvent) => {
      const p = press.current;
      // Moving a touch's capture from the link to the bar makes the link lose it (the event bubbles here): only the bar's own loss counts.
      if (!p || event.pointerId !== p.id || (event.type === "lostpointercapture" && event.target !== bar)) return;
      end(p);
      setPreview(null);
    };
    // Touch moves are cancelled only once the press is a hold or a sideways slide, so the page cannot scroll under the finger then; before
    // that the browser may scroll as usual (touch-action: pan-y on the bar).
    // A press that picked a menu back up cancels them from the start, so its first move goes to the menu, not to a scroll.
    const onTouchMove = (event: TouchEvent) => { const p = press.current; if (p && (p.mode !== "pressed" || p.resumed) && event.cancelable) event.preventDefault(); };
    // Android fires contextmenu on a long press: the hold opens the menu itself, so only the system menu is stopped. A right-click opens it too.
    const onContextMenu = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest<HTMLElement>("[data-phone-tab]");
      if (!link) return;
      event.preventDefault();
      const p = press.current;
      if (p) { if (p.mode !== "menu") { clearTimer(p); openMenuFor(p); } return; }
      const tab = live.current.tabs.find((entry) => entry.id === link.dataset.phoneTab);
      if (hasMenu(tab) && tab) setOpenTab(tab.id);
    };
    // After a slide or a hold the browser's click (on the link the finger started on) must not open that link.
    const onClick = (event: MouseEvent) => { if (event.timeStamp < suppressClickUntil.current) { event.preventDefault(); event.stopPropagation(); } };

    // Moves, the release and a cancel are heard on the window: a mouse (no implicit capture) may leave the bar before the press locks, and a
    // release outside it must still end the press. Captured and touch events bubble there too.
    bar.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    bar.addEventListener("lostpointercapture", onCancel);
    bar.addEventListener("touchmove", onTouchMove, { passive: false });
    bar.addEventListener("contextmenu", onContextMenu);
    bar.addEventListener("click", onClick, true);
    return () => {
      const p = press.current;
      if (p) end(p);
      bar.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      bar.removeEventListener("lostpointercapture", onCancel);
      bar.removeEventListener("touchmove", onTouchMove);
      bar.removeEventListener("contextmenu", onContextMenu);
      bar.removeEventListener("click", onClick, true);
    };
  }, [bar, router, setOpenTab, setPreview]);

  useEffect(() => () => { if (previewTimer.current) window.clearTimeout(previewTimer.current); }, []);
  return { attachBar: setBar, openTab, setOpenTab, closeTab, preview };
}
