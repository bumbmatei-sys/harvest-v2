/**
 * Phone scroll chrome (founder, 12 Dec 2026): on phones the bottom tab bar slides away while the person scrolls down and comes back when they
 * scroll up; the page pills above it slide down into the space it leaves. Pure decision logic, shared by the client controller
 * (src/components/phone-nav/scroll-chrome.ts) and its unit test.
 */
export type ChromeState = { hidden: boolean; /** Scroll position of the last change (or reset); deltas are measured from here. */ anchor: number;
  /** Where the last scroll left the page, to tell a page that changed size (a chapter loading, the browser bar) from a person scrolling. */ last?: number; max?: number; view?: number;
  /** Just reset (a new page, back to one, a sheet) and nobody has touched it since: every scroll only says where the page was put. */ fresh?: boolean };
export type ChromeInput = {
  /** The scroller's scrollTop (may be negative or past `max` during an overscroll bounce). */ y: number;
  /** The scroller's largest scrollTop (scrollHeight - clientHeight). */ max: number;
  /** The scroller's clientHeight. */ view?: number;
  /** A dialog or sheet is open, a field has the keyboard, or focus is inside the chrome: always show. */ blocked?: boolean;
};

/** Scrolling down this far (px, from the anchor) hides the chrome. */
export const chromeThreshold = 8;
/** Showing it again takes a clearer scroll up, so a finger that wavers does not make it jump. */
export const chromeShowThreshold = 24;
/** Within this many px of the top of the page the chrome always shows. */
export const chromeEdge = 4;
/** Slide time in ms; 0 (instant) when the person asked for reduced motion. */
export const chromeDuration = (reducedMotion: boolean) => (reducedMotion ? 0 : 200);
export const initialChrome: ChromeState = { hidden: false, anchor: 0 };

/**
 * Down hides it and it stays hidden, also at the end of the page; a clear scroll up shows it, and so does the top. An overscroll bounce is not
 * scrolling (the position is held inside the page), and neither is the page changing size under the finger.
 */
export function nextChrome(state: ChromeState, { y: raw, max, view, blocked = false }: ChromeInput, threshold = chromeThreshold): ChromeState {
  const y = Math.min(Math.max(raw, 0), Math.max(max, 0));
  const to = (hidden: boolean, anchor: number): ChromeState => ({ hidden, anchor, last: y, max, view, ...(state.fresh ? { fresh: true } : {}) });
  // Movement the page made by itself when it changed size: pulled back because it got shorter, or pushed down by content added above.
  const grew = state.max === undefined ? 0 : max - state.max, moved = y - (state.last ?? y);
  const byThePage = (state.view !== view || grew !== 0) && ((grew < 0 && y >= max - 1) || (grew > 0 && Math.abs(moved - grew) <= 2));
  // At the top, or on a page with nothing to scroll.
  if (blocked || y <= chromeEdge) return to(false, y);
  if (byThePage || state.fresh) return to(state.hidden, y);
  const delta = y - state.anchor;
  // The anchor follows the furthest point in the direction already taken, so "a scroll up" is measured from where the person turned round.
  if (state.hidden ? delta >= 0 : delta <= 0) return to(state.hidden, y);
  if (Math.abs(delta) < (state.hidden ? chromeShowThreshold : threshold)) return to(state.hidden, state.anchor);
  return to(!state.hidden, y);
}
