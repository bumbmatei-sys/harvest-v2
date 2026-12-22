"use client";
import { useEffect, useSyncExternalStore } from "react";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { chromeDuration, initialChrome, nextChrome, type ChromeState } from "@/lib/scroll-chrome";

/**
 * Phone scroll chrome (founder, 12 Dec 2026). Below 1024px, scrolling the page down hides the bottom tab bar and scrolling up brings it back. One
 * controller for the whole document: it listens to the page's real scroller (the window in the free app, `#main-content` in the ministry shell, or
 * an element a page marks `data-scroll-chrome-root`) and sets `data-chrome-hidden` on <html>. globals.css does the movement (transform and opacity,
 * 200ms, instant with reduced motion): the tab bar slides out, the dock's pill row and + slide down into its place.
 *
 * Opt-in for pages (the Bible reader): mark elements, no registration needed.
 * - `data-scroll-chrome="bottom"`: a page's own bottom control (a fixed chapter pill, the community forum pencil); it moves down with the pill row
 *   while the tab bar is away (by `--scroll-chrome-shift`: the phone dock's tab bar and gap, or the community bar and its bottom inset).
 * - `data-scroll-chrome="top"`: a page's top controls; they slide up and fade out together with the tab bar.
 * - `useScrollChrome()` returns `{ hidden }` for anything that needs it in script, and keeps the controller running on a page without a dock.
 * The community shell's own bar (`CommunityDock`, `data-community-bar`) starts the same controller and hides the same way.
 *
 * Never hides while a dialog or sheet is open, while a field has focus (the virtual keyboard), or while keyboard focus (:focus-visible) is inside
 * the chrome; a tapped tab keeps focus without hiding being blocked. Always shows at the very top of the page and after a navigation.
 */
const phone = "(width < 64rem)";
const chrome = "[data-phone-dock], [data-community-bar], [data-scroll-chrome]";
const editable = "input:not([type=button],[type=submit],[type=reset],[type=checkbox],[type=radio],[type=range],[type=color],[type=file],[type=image]), textarea, select, [contenteditable]:not([contenteditable=false])";

let state: ChromeState = initialChrome;
let users = 0;
let source: EventTarget | null = null;
let detach: (() => void) | null = null;
const listeners = new Set<() => void>();

function apply(next: ChromeState) {
  const changed = next.hidden !== state.hidden;
  state = next;
  if (!changed) return;
  document.documentElement.toggleAttribute("data-chrome-hidden", next.hidden);
  listeners.forEach((listener) => listener());
}
function blocked() {
  if (document.body.hasAttribute("data-scroll-locked") || document.querySelector(":is([role=dialog], [role=alertdialog])[data-state=open]")) return true;
  const active = document.activeElement;
  // Keyboard focus in the chrome only: a tab or pill a finger tapped keeps focus (the dock stays mounted across pages) and must not pin the bar.
  return active instanceof Element && (active.matches(editable) || (active.closest(chrome) !== null && active.matches(":focus-visible")));
}
function scroller(target: EventTarget | null): Element | null {
  if (target === document) return document.scrollingElement;
  return target instanceof HTMLElement && (target.id === "main-content" || target.hasAttribute("data-scroll-chrome-root")) ? target : null;
}
function attach() {
  const media = matchMedia(phone), motion = matchMedia(REDUCED_MOTION_QUERY);
  const root = document.documentElement;
  const duration = () => root.style.setProperty("--chrome-duration", `${chromeDuration(motion.matches)}ms`);
  const onScroll = (event: Event) => {
    if (!media.matches) return;
    const element = scroller(event.target);
    if (!element) return;
    const y = element.scrollTop;
    // Another scroller than the last one (a page with its own) is measured from its own top.
    if (event.target !== source) { if (source) state = { hidden: state.hidden, anchor: 0 }; source = event.target; }
    apply(nextChrome(state, { y, max: element.scrollHeight - element.clientHeight, view: element.clientHeight, blocked: blocked() }));
  };
  const show = () => apply({ ...state, hidden: false });
  // A finger, the wheel or a key after a reset: what follows is a person scrolling. (The position is not read here: the page may already have moved.)
  const onInput = () => { if (state.fresh) state = { ...state, fresh: false }; };
  const inputs = ["touchstart", "wheel", "keydown"] as const;
  const onFocus = (event: FocusEvent) => { const target = event.target; if (target instanceof Element && ((target.closest(chrome) && target.matches(":focus-visible")) || target.matches(editable))) show(); };
  const onMedia = () => { if (!media.matches) show(); };
  duration();
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });
  document.addEventListener("focusin", onFocus);
  for (const type of inputs) document.addEventListener(type, onInput, { capture: true, passive: true });
  media.addEventListener("change", onMedia);
  motion.addEventListener("change", duration);
  return () => {
    document.removeEventListener("scroll", onScroll, { capture: true });
    document.removeEventListener("focusin", onFocus);
    for (const type of inputs) document.removeEventListener(type, onInput, { capture: true });
    media.removeEventListener("change", onMedia);
    motion.removeEventListener("change", duration);
    root.removeAttribute("data-chrome-hidden");
    root.style.removeProperty("--chrome-duration");
    state = initialChrome; source = null;
  };
}
/** Shows the chrome again and measures from where the page is: a scroll the browser makes itself (Back, a verse in the address) is only that start. */
export function resetScrollChrome() {
  source = null;
  const main = document.getElementById("main-content");
  const page = main && main.scrollHeight > main.clientHeight ? main : document.scrollingElement;
  apply({ hidden: false, anchor: page?.scrollTop ?? 0, fresh: true });
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** Keeps the scroll chrome controller running while mounted and returns whether the chrome is hidden now. */
export function useScrollChrome(): { hidden: boolean } {
  useEffect(() => {
    if (users++ === 0) detach = attach();
    return () => { if (--users === 0) { detach?.(); detach = null; } };
  }, []);
  return { hidden: useSyncExternalStore(subscribe, () => state.hidden, () => false) };
}
