/** The answer header of our own API that names the build that served it, and this build's name. */
export const buildHeader = "x-harvest-build";
export const thisBuild = process.env.NEXT_PUBLIC_HARVEST_APP_VERSION ?? "dev";

/** An answer the browser may have kept says nothing about the server now: an old copy would name an old build. */
export function servedByAnotherBuild(headers: Headers) {
  const build = headers.get(buildHeader);
  return !!build && build !== thisBuild && !/max-age=[1-9]|immutable/i.test(headers.get("cache-control") ?? "");
}

/** The kinds of field a person's words go into. A search box, a password or a switch is not something to lose. */
const textLike = new Set(["text", "email", "tel", "url", "number", "date", "datetime-local", "time", "month", "week"]);
export function wordsField(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof HTMLElement) || target.closest('[role="search"]')) return null;
  if (target instanceof HTMLTextAreaElement || target.isContentEditable) return target;
  return target instanceof HTMLInputElement && textLike.has(target.type) ? target : null;
}
export const fieldValue = (field: HTMLElement) => field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field.value : field.textContent ?? "";

/** Whether a field the person typed in is still on the screen with words in it that were not there before. */
export const hasTypedWords = (typed: Map<HTMLElement, string>) =>
  [...typed].some(([field, before]) => field.isConnected && fieldValue(field) !== before && fieldValue(field).trim() !== "");

type Router = { refresh: () => void; push: (href: string, options?: never) => void; replace: (href: string, options?: never) => void };
/** Says whether a page load must wait; set by components/new-version.tsx while it is on screen. */
export const release: { held: () => boolean } = { held: () => false };

/**
 * Puts the question in front of the app's one router. It runs before the first draw (instrumentation-client.ts): `useRouter` hands each screen its own
 * copy of these functions, taken when it draws.
 */
export function guardRouter(router: Router) {
  const { refresh, push, replace } = router;
  // A drawer or a tab is an address of the same page: going there would load it anew and empty the fields behind it.
  const samePage = (href: string) => new URL(href, window.location.href).pathname === window.location.pathname;
  router.refresh = () => { if (!release.held()) refresh(); };
  router.push = (href, options) => { if (!samePage(href) || !release.held()) push(href, options); };
  router.replace = (href, options) => { if (!samePage(href) || !release.held()) replace(href, options); };
}
