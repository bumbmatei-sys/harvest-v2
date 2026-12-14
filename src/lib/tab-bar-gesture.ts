/**
 * Phone bottom bar press-and-slide (Phase 7, founder's 12 Dec 2026 staging test): the pure rules behind src/components/phone-nav/tab-bar-gesture.ts.
 *
 * - Tap: opens the tab (the link's own behaviour, unchanged).
 * - Hold (HOLD_MS without moving): opens the tab's sections menu (as before). Still holding, slide sideways along the bar: the menu follows the
 *   tab under the finger, only that tab's menu shows. Slide up onto a menu item and let go to open that section. Letting go on the bar keeps
 *   the menu open (as before) so an item can still be tapped.
 * - Pressing again on the tab whose menu was left open picks the menu back up: it stays up (a press on the bar is not a tap outside it), and
 *   sliding sideways or up works at once, as during the hold that opened it. A quick tap there closes the menu and opens the tab, as before.
 *   A press on any other tab closes the menu first.
 * - Plain sideways swipe on the bar: the selection follows the finger; letting go opens the tab under it. A short fast flick moves one tab.
 *   Resting on a tab for HOLD_MS during the swipe opens its menu, as a hold would.
 * The screen never changes while the finger is down; only the release navigates.
 */
export { lockAxis, releaseVelocity, type Axis, type Sample } from "./section-swipe";

export const HOLD_MS = 500;
/** A flick that ends on the tab where it started still moves one tab when it is this fast (px per ms) and this long (px). */
export const FLICK_VELOCITY = 0.5;
export const FLICK_DISTANCE = 24;
/** How far above the bar's top edge the finger still counts as on the bar (a finger drifts while sliding sideways). */
export const BAR_SLACK = 12;

export type TabSpan = { left: number; right: number };

/** The tab under x: the one whose span holds it, else the nearest (a finger past the bar's ends keeps the end tab). -1 with no tabs. */
export function tabIndexAt(x: number, spans: readonly TabSpan[]): number {
  let best = -1, distance = Infinity;
  spans.forEach((span, index) => {
    const away = x < span.left ? span.left - x : x > span.right ? x - span.right : 0;
    if (away < distance) { best = index; distance = away; }
  });
  return best;
}

export const onBar = (y: number, barTop: number, slack = BAR_SLACK) => y >= barTop - slack;

export type TabRelease =
  | { kind: "item"; tab: number; section: string }
  | { kind: "tab"; tab: number }
  /** Leave the open menu as it is (a hold let go on the bar, as before this change). */
  | { kind: "keep" }
  | { kind: "close" }
  /** A plain tap while a menu is open: the menu closes and the link opens itself (a tap outside the menu did this before the bar owned it). */
  | { kind: "dismiss" }
  /** Not a gesture: a plain tap, the link opens itself. */
  | { kind: "none" };

export type ReleaseInput = {
  /** pressed: no slide and no hold yet (a tap). slide: moved sideways. menu: a hold opened a menu during this press. */
  mode: "pressed" | "slide" | "menu";
  start: number; hovered: number; count: number;
  dx: number; velocity: number;
  overBar: boolean;
  /** The tab whose menu shows now, or -1. */
  menuTab: number;
  /** The menu item under the finger (its section id), when the finger is on one. */
  item: string | null;
};

export function decideTabRelease({ mode, start, hovered, count, dx, velocity, overBar, menuTab, item }: ReleaseInput): TabRelease {
  if (mode === "pressed") return menuTab >= 0 ? { kind: "dismiss" } : { kind: "none" };
  if (item !== null && menuTab >= 0) return { kind: "item", tab: menuTab, section: item };
  if (menuTab >= 0) return overBar ? { kind: "keep" } : { kind: "close" };
  // Dragging the finger off the bar calls a slide off, as it does a hold.
  if (!overBar) return { kind: "none" };
  let target = hovered;
  if (mode === "slide" && target === start && Math.abs(dx) >= FLICK_DISTANCE && Math.abs(velocity) >= FLICK_VELOCITY && Math.sign(dx) === Math.sign(velocity)) {
    target = start + Math.sign(dx);
  }
  if (target < 0 || target >= count || target === start) return { kind: "none" };
  return { kind: "tab", tab: target };
}

/**
 * What a new press does to a menu left open by an earlier hold (openTab: its tab's index, -1 for none). resume: the press is on that menu's own
 * tab, the menu stays and any move carries it on; close: the press is on another tab, the menu closes; none: no menu is open.
 */
export function pressOnOpenMenu(openTab: number, pressed: number): "resume" | "close" | "none" {
  if (openTab < 0) return "none";
  return openTab === pressed ? "resume" : "close";
}
