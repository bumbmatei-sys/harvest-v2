/** How much of a big community's lists is read at once. More is asked for, never cut off silently (docs/plans/lots-of-data.md). */
export const memberPage = 1000, moderationPage = 2000, commentPage = 500, listLimit = 20_000;
/** A `?more=2` or `?comments=3` style count of pages: a whole number from 1, bounded by what one read may return. */
export function pages(value: string | string[] | undefined, size: number): number {
  const asked = Number(typeof value === "string" ? value : 1);
  return Number.isInteger(asked) && asked > 1 ? Math.min(asked, Math.ceil(listLimit / size)) : 1;
}
/** The words of a `?q=` search, trimmed and bounded. */
export const searchWords = (value: string | string[] | undefined) => (typeof value === "string" ? value.trim().slice(0, 80) : "");
