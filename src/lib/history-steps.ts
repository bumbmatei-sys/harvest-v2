/** How many entries back `target` lies when only entries of the current page stand between (a closed sheet leaves one); 0 when it does not. */
export function stepsBack(urls: readonly string[], index: number, target: string): number {
  const path = (url: string) => new URL(url, "http://x").pathname;
  const here = urls[index] === undefined ? "" : path(urls[index]!), wanted = path(target);
  for (let at = index - 1; at >= 0; at--) {
    const under = path(urls[at]!);
    if (under === wanted) return index - at;
    if (under !== here) return 0;
  }
  return 0;
}

type NavigationLike = { entries(): { url: string | null }[]; currentEntry: { index: number } | null };

/** The same from the browser's own history; 0 without the Navigation API. */
export function stepsDown(href: string): number {
  const navigation = (window as unknown as { navigation?: NavigationLike }).navigation;
  const index = navigation?.currentEntry?.index;
  return navigation && index !== undefined ? stepsBack(navigation.entries().map((entry) => entry.url ?? ""), index, href) : 0;
}
