/**
 * Whether a tap starts an in-app page change that an outline should cover (U01-07, then founder 2 Jan 2027). Pure, so the rules are tested without a browser.
 * The outline is drawn from the root layout on in-app navigation only (a loading.tsx streams the page behind a Suspense boundary, which on a full load leaves a
 * hidden second copy of the page and turns a not-found into a 200: docs/performance/2026-12-14-slow-sections.md).
 */
/** Short enough to read as the answer to the tap (under 100 ms), long enough that a screen already at hand never flashes an outline. */
export const SKELETON_DELAY_MS = 50;
export const SKELETON_GIVE_UP_MS = 10_000;
/** Sent by src/instrumentation-client.ts when the router starts a page change. */
export const NAVIGATION_EVENT = "harvest:navigate";

export type ClickFacts = {
  button: number; modifier: boolean; defaultPrevented: boolean;
  /** The anchor's `href` as the browser resolved it (absolute), and the page's own address. */
  href: string | null; target: string | null; download: boolean;
  currentHref: string;
};

/** The pathname the click leads to when it starts an in-app page change, else null. */
export function pendingTarget(click: ClickFacts): string | null {
  if (click.button !== 0 || click.modifier || click.defaultPrevented || click.download || !click.href) return null;
  if (click.target && click.target !== "_self") return null;
  let url: URL, current: URL;
  try { url = new URL(click.href, click.currentHref); current = new URL(click.currentHref); } catch { return null; }
  if (url.origin !== current.origin || url.pathname === current.pathname) return null;
  // Files, exports and other routes that answer with data, not a page.
  if (url.pathname.startsWith("/api/") || /\.[a-z0-9]{2,5}$/i.test(url.pathname)) return null;
  return url.pathname;
}
