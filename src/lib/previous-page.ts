/** The last page shown in this tab that keeps the normal menu, so a page that takes over the sidebar can lead back to it. Memory only: a direct load has none. */
export type PlainPage = { tenant: string; href: string; label: string };
let last: PlainPage | null = null;
export function rememberPlainPage(page: PlainPage) { last = page; }
export function previousPlainPage(tenant: string) { return last?.tenant === tenant ? last : null; }
