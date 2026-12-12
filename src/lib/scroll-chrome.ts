/**
 * Phone scroll chrome (founder, 12 Dec 2026): on phones the bottom tab bar slides away while the person scrolls down and comes back when they
 * scroll up; the page pills above it slide down into the space it leaves. Pure decision logic, shared by the client controller
 * (src/components/phone-nav/scroll-chrome.ts) and its unit test.
 */
export type ChromeState = { hidden: boolean; /** Scroll position of the last change (or reset); deltas are measured from here. */ anchor: number };
export type ChromeInput = {
  /** The scroller's scrollTop (may be negative or past `max` during an overscroll bounce). */ y: number;
  /** The scroller's largest scrollTop (scrollHeight - clientHeight). */ max: number;
  /** A dialog or sheet is open, a field has the keyboard, or focus is inside the chrome: always show. */ blocked?: boolean;
};

/** Scroll deltas smaller than this (px, accumulated from the anchor) change nothing. */
export const chromeThreshold = 8;
/** Within this many px of the top or the bottom of the page the chrome always shows. */
export const chromeEdge = 4;
/** Slide time in ms; 0 (instant) when the person asked for reduced motion. */
export const chromeDuration = (reducedMotion: boolean) => (reducedMotion ? 0 : 200);
export const initialChrome: ChromeState = { hidden: false, anchor: 0 };

export function nextChrome(state: ChromeState, { y, max, blocked = false }: ChromeInput, threshold = chromeThreshold): ChromeState {
  if (blocked || y <= chromeEdge || y >= max - chromeEdge) return state.hidden || state.anchor !== y ? { hidden: false, anchor: y } : state;
  const delta = y - state.anchor;
  if (Math.abs(delta) < threshold) return state;
  return { hidden: delta > 0, anchor: y };
}
