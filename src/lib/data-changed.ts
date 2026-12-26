/**
 * "Something was saved." Sent once for every successful change the app makes (components/fresh-pages.tsx), so what was read before is known to be out of
 * date. A list that reads its rows itself, in the browser, listens with useDataChanged; a list drawn from the server's props needs nothing.
 */
export const dataChangedEvent = "harvest:data-changed";

/** Posted by the page on its own, over and over, changing nothing a person would look for in a list. Counting these would refetch on every Back. */
const background = [/^\/api\/web-vitals$/, /^\/api\/auth\//, /\/presence$/];

/** Whether a request that succeeded changed something on this app: a write to our own API, other than the background ones. */
/** `address` is as the caller wrote it (a path or a whole address); `page` is the address of the page that sent it. */
export function isChange(method: string, address: string, page: string): boolean {
  if (/^(get|head|options)$/i.test(method)) return false;
  let url: URL, here: URL;
  try { here = new URL(page); url = new URL(address, here); } catch { return false; }
  return url.origin === here.origin && url.pathname.startsWith("/api/") && !background.some((pattern) => pattern.test(url.pathname));
}
