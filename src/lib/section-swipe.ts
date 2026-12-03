/**
 * Phone section swipe (stacked on the Harvest Mobile M1 phone menu): the pure rules behind swiping the main content sideways between the open tab's
 * section pills. No DOM writes and no React here, so every threshold is unit-tested; the wiring lives in src/components/phone-nav/section-swipe.ts.
 */

/** Movement (px) before a gesture is locked as sideways or up-and-down. */
export const LOCK_DISTANCE = 10;
/** A release commits past this share of the surface width... */
export const COMMIT_RATIO = 0.3;
/** ...or when the finger leaves faster than this (px per ms) in the swipe's direction. */
export const COMMIT_VELOCITY = 0.5;
/** Past the first or last section the content follows the finger at this fraction (rubber band) and always springs back. */
export const RUBBER_BAND = 0.3;
/** Touches that start this close (px) to the left or right screen edge belong to the system back gesture. */
export const EDGE_ZONE = 24;
/** The iOS sheet curve, used for the commit slide, the spring back and the pill indicator. */
export const IOS_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
export const COMMIT_MIN_MS = 280;
export const COMMIT_MAX_MS = 380;
export const SPRING_BACK_MS = 320;
/** Only the newest samples count towards the release velocity. */
export const VELOCITY_WINDOW_MS = 100;

export type Axis = "pending" | "horizontal" | "vertical";
/** Locks the gesture once it has moved LOCK_DISTANCE; sideways only when the horizontal movement clearly leads. */
export function lockAxis(dx: number, dy: number, threshold = LOCK_DISTANCE): Axis {
  if (Math.hypot(dx, dy) < threshold) return "pending";
  return Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
}

/** -1 opens the previous section (finger moves right), 1 the next (finger moves left), 0 none. */
export type Direction = -1 | 0 | 1;
export const directionOf = (dx: number): Direction => (dx < 0 ? 1 : dx > 0 ? -1 : 0);

/** Whether a neighbour exists on the side the finger is pulling towards. */
export function hasNeighbour(index: number, count: number, direction: Direction): boolean {
  if (direction === 0) return false;
  const target = index + direction;
  return target >= 0 && target < count;
}

/** The offset the content shows for a finger offset: 1:1 towards a neighbour, rubber band towards an end. */
export function dragOffset(dx: number, index: number, count: number, factor = RUBBER_BAND): number {
  return hasNeighbour(index, count, directionOf(dx)) ? dx : dx * factor;
}

/** The drag's progress from 0 to 1 towards the neighbour, for the pill indicator and the pill row scroll. */
export function dragProgress(offset: number, width: number): number {
  if (width <= 0) return 0;
  return Math.min(1, Math.abs(offset) / width);
}

export type Sample = { t: number; x: number };
/** Release velocity (px per ms, positive = rightwards) over the newest VELOCITY_WINDOW_MS of samples. */
export function releaseVelocity(samples: readonly Sample[], windowMs = VELOCITY_WINDOW_MS): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  let first = samples[samples.length - 2];
  for (let i = samples.length - 2; i >= 0; i--) {
    if (last.t - samples[i].t > windowMs) break;
    first = samples[i];
  }
  const dt = last.t - first.t;
  return dt > 0 ? (last.x - first.x) / dt : 0;
}

export type Release = { commit: false } | { commit: true; direction: 1 | -1; durationMs: number };
/**
 * Commit or spring back on release. Commits towards an existing neighbour when the content has travelled more than COMMIT_RATIO of the width,
 * or the finger leaves faster than COMMIT_VELOCITY in that direction; a fling back the other way cancels. Ends always spring back.
 */
export function decideRelease({ dx, velocity, width, index, count }: { dx: number; velocity: number; width: number; index: number; count: number }): Release {
  const direction = directionOf(dx);
  if (direction === 0 || width <= 0 || !hasNeighbour(index, count, direction)) return { commit: false };
  const along = -direction * velocity; // positive when the finger moves the way the content is going
  const far = Math.abs(dx) > width * COMMIT_RATIO;
  const fast = along > COMMIT_VELOCITY;
  const flungBack = along < -COMMIT_VELOCITY;
  if (flungBack || !(far || fast)) return { commit: false };
  return { commit: true, direction, durationMs: commitDuration(width - Math.abs(dx), Math.max(along, 0)) };
}

/**
 * Commit slide length: the curve starts at 2.25x its average speed (0.72 / 0.32), so a slide of `remaining` px over T ms leaves at
 * 2.25 * remaining / T. Matching the finger's speed carries its momentum; clamped to COMMIT_MIN_MS..COMMIT_MAX_MS.
 */
export function commitDuration(remaining: number, speed: number): number {
  if (speed <= 0 || remaining <= 0) return COMMIT_MAX_MS;
  const matched = (2.25 * remaining) / speed;
  return Math.round(Math.min(COMMIT_MAX_MS, Math.max(COMMIT_MIN_MS, matched)));
}

/** Linear interpolation, for the indicator and the pill row scroll during a drag. */
export const lerp = (from: number, to: number, progress: number) => from + (to - from) * progress;

/** The pill row scroll that keeps a pill (left edge and width within the row's content) fully visible, with a little margin. */
export function scrollToReveal({ left, width, scrollLeft, viewport, max, margin = 16 }: { left: number; width: number; scrollLeft: number; viewport: number; max: number; margin?: number }): number {
  let next = scrollLeft;
  if (left - margin < scrollLeft) next = left - margin;
  else if (left + width + margin > scrollLeft + viewport) next = left + width + margin - viewport;
  return Math.max(0, Math.min(max, next));
}

/** The smallest slice of an element the eligibility check reads, so it can be tested without a browser. */
export type SwipeNode = {
  tagName: string;
  parentElement: SwipeNode | null;
  isContentEditable?: boolean;
  scrollWidth: number;
  clientWidth: number;
  hasAttribute(name: string): boolean;
  getAttribute(name: string): string | null;
};
/** Roles and markers that own their own gestures or text entry. */
const OPT_OUT_ROLES = new Set(["textbox", "searchbox", "combobox", "slider", "dialog", "alertdialog", "menu", "listbox"]);
const OPT_OUT_SLOTS = new Set(["carousel", "sheet-content", "drawer-content", "popover-content", "dialog-content", "dropdown-menu-content", "select-content"]);
const TEXT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export type BlockReason = "edge" | "text" | "opt-out" | "popup" | "overlay" | "scroller" | null;
/**
 * Why a touch starting on `target` must not start a section swipe, or null when it may. Walks from the target up to (not including) `surface`:
 * text fields, contenteditable, menu and popover triggers, dialogs/sheets/popovers, carousels, editors and maps (`data-no-section-swipe`), and any element that can
 * scroll sideways (`overflowX` from the injected style reader, so a test needs no layout engine).
 */
export function blockReason({ target, surface, x, viewportWidth, overflowX, edge = EDGE_ZONE }: {
  target: SwipeNode | null; surface: SwipeNode; x: number; viewportWidth: number; overflowX: (node: SwipeNode) => string; edge?: number;
}): BlockReason {
  if (x < edge || x > viewportWidth - edge) return "edge";
  for (let node = target; node && node !== surface; node = node.parentElement) {
    if (TEXT_TAGS.has(node.tagName) || node.isContentEditable || node.getAttribute("contenteditable") === "true") return "text";
    const role = node.getAttribute("role");
    if (role === "textbox" || role === "searchbox" || role === "combobox" || role === "slider") return "text";
    if (node.hasAttribute("data-no-section-swipe")) return "opt-out";
    // Menu and popover triggers open on touch-down, so a swipe that starts on one would leave its menu open behind the slide.
    const popup = node.getAttribute("aria-haspopup");
    if (popup && popup !== "false") return "popup";
    if ((role && OPT_OUT_ROLES.has(role)) || OPT_OUT_SLOTS.has(node.getAttribute("data-slot") ?? "") || node.getAttribute("aria-modal") === "true") return "overlay";
    // Carousels and every drag-and-drop handle (sortable and draggable activators carry a role description, often translated): their own
    // sideways drag must win, so any element with a role description opts out.
    if (node.hasAttribute("aria-roledescription")) return "opt-out";
    if (node.scrollWidth > node.clientWidth + 1) {
      const overflow = overflowX(node);
      if (overflow === "auto" || overflow === "scroll") return "scroller";
    }
  }
  return null;
}
