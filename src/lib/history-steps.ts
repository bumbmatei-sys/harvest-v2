/**
 * How many entries back `target` lies when only entries of the current page stand between (a closed sheet leaves one); 0 when it does not. `exact` also
 * compares what follows the "?": somewhere a person pressed, such as another draft, is not the same page without it. A back arrow compares the path only.
 */
export function stepsBack(urls: readonly string[], index: number, target: string, exact = false): number {
  const path = (url: string) => new URL(url, "http://x").pathname;
  const full = (url: string) => { const at = new URL(url, "http://x"); return exact ? `${at.pathname}${at.search}` : at.pathname; };
  const here = urls[index] === undefined ? "" : path(urls[index]!), wanted = full(target);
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
