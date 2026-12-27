/**
 * How many entries back `target` lies when only entries of the current page stand between (a closed sheet leaves one); 0 when it does not. `exact` also
 * compares what follows the "?": somewhere a person pressed, such as another draft, is not the same page without it. A back arrow compares the path only,
 * unless the path is the current page's own.
 */
export function stepsBack(urls: readonly string[], index: number, target: string, exact = false): number {
  const path = (url: string) => new URL(url, "http://x").pathname;
  const here = urls[index] === undefined ? "" : path(urls[index]!);
  // Where the target is this page without its query (a course, from one of its lessons), the path alone would take this page's own entries for it.
  const whole = exact || path(target) === here;
  const full = (url: string) => { const at = new URL(url, "http://x"); return whole ? `${at.pathname}${at.search}` : at.pathname; };
  const wanted = full(target);
  // Going to the very address one is on (an editor's "Reload latest version") is not a step back: an entry under it is only a copy of this page.
  if (whole && urls[index] !== undefined && full(urls[index]!) === wanted) return 0;
  for (let at = index - 1; at >= 0; at--) {
    if (full(urls[at]!) === wanted) return index - at;
    if (path(urls[at]!) !== here) return 0;
  }
  return 0;
}

type NavigationLike = { entries(): { url: string | null }[]; currentEntry: { index: number } | null };

/** The same from the browser's own history; 0 without the Navigation API. */
export function stepsDown(href: string, exact = false): number {
  const navigation = (window as unknown as { navigation?: NavigationLike }).navigation;
  const index = navigation?.currentEntry?.index;
  return navigation && index !== undefined ? stepsBack(navigation.entries().map((entry) => entry.url ?? ""), index, href, exact) : 0;
}
