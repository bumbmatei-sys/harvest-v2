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

/** Every text and number a request carried, however deep. */
function sent(body: unknown, into = new Set<string>()) {
  if (typeof body === "string" || typeof body === "number") into.add(String(body).trim());
  else if (body && typeof body === "object") for (const value of Object.values(body)) sent(value, into);
  return into;
}

/**
 * Words that were just saved are not unsaved. A field is saved when its words were in what was sent, and so is everything typed in the same form.
 * `body` is a request that succeeded.
 */
export function forgetSaved(typed: Map<HTMLElement, string>, body: unknown) {
  if (typeof body !== "string") return;
  let values: Set<string>;
  try { values = sent(JSON.parse(body)); } catch { return; }
  const saved = [...typed.keys()].filter((field) => fieldValue(field).trim() !== "" && values.has(fieldValue(field).trim()));
  const forms = new Set(saved.flatMap((field) => field.closest("form") ?? []));
  for (const field of [...typed.keys()]) if (saved.includes(field) || forms.has(field.closest("form")!)) typed.delete(field);
}

export type Router = { refresh: () => void; push: (href: string, options?: never) => void; replace: (href: string, options?: never) => void };
/** Set by components/new-version.tsx while it is on screen: whether a page load might lose words, and the answer that also says so. */
export const release: { maybe: () => boolean; held: () => boolean } = { maybe: () => false, held: () => false };

/** A drawer or a tab is an address of the same page. */
export const samePage = (href: string) => { const here = new URL(window.location.href), url = new URL(href, here); return url.origin === here.origin && url.pathname === here.pathname; };

const guarded = new WeakSet<Router>();
/** Puts the question in front of the app's one router. `useRouter` hands each screen its own copy of these functions, so this runs before they draw. */
export function guardRouter(router: Router) {
  if (guarded.has(router)) return;
  guarded.add(router);
  const { refresh, push, replace } = router;
  // Only when a load might lose words is the question put one step later: a form that has just saved empties its fields in the same step.
  const unlessHeld = (go: () => void, instead?: () => void) => { if (!release.maybe()) go(); else window.setTimeout(() => { if (!release.held()) go(); else instead?.(); }); };
  router.refresh = () => unlessHeld(refresh);
  // A drawer or a tab always opens: while a load would lose words, only the address changes, which asks the server for nothing.
  router.push = (href, options) => { if (samePage(href)) unlessHeld(() => push(href, options), () => window.history.pushState(null, "", href)); else push(href, options); };
  router.replace = (href, options) => { if (samePage(href)) unlessHeld(() => replace(href, options), () => window.history.replaceState(null, "", href)); else replace(href, options); };
}
