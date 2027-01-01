/**
 * Whether a click starts an in-app page change that a skeleton should cover (U01-07). Pure, so the rules are tested without a browser. The skeleton is driven
 * from the shell on in-app navigation only (a loading.tsx streams the page behind a Suspense boundary, which on a full load leaves a hidden second copy of the
 * page and turns a not-found into a 200: docs/performance/2026-12-14-slow-sections.md). The phone's own bars slide their placeholder, so their links are left out.
 */
export const SKELETON_DELAY_MS = 120;
export const SKELETON_GIVE_UP_MS = 10_000;

export type ClickFacts = {
  button: number; modifier: boolean; defaultPrevented: boolean;
  /** The anchor's `href` as the browser resolved it (absolute), and the page's own address. */
  href: string | null; target: string | null; download: boolean; inOwnPlaceholder: boolean;
  currentHref: string;
};

/** The pathname the click leads to when it starts an in-app page change, else null. */
export function pendingTarget(click: ClickFacts): string | null {
  if (click.button !== 0 || click.modifier || click.defaultPrevented || click.download || click.inOwnPlaceholder || !click.href) return null;
  if (click.target && click.target !== "_self") return null;
  let url: URL, current: URL;
  try { url = new URL(click.href, click.currentHref); current = new URL(click.currentHref); } catch { return null; }
  if (url.origin !== current.origin || url.pathname === current.pathname) return null;
  // Files, exports and other routes that answer with data, not a page.
  if (url.pathname.startsWith("/api/") || /\.[a-z0-9]{2,5}$/i.test(url.pathname)) return null;
  return url.pathname;
}
