import { z } from "zod";

/** Office browser limits (0232). Shared by the screen, the routes and the database checks. */
export const bookmarkTitleMax = 120, bookmarkUrlMax = 2048, bookmarksPerPerson = 200, browserTabsMax = 10;

/**
 * The address the person typed, as an http(s) address, or null. A bare domain ("example.org/path") gets https:// added. Anything else (other schemes,
 * spaces, user names or passwords in the address, no host, longer than 2048 characters) is refused: there is no search engine.
 */
export function browserAddress(input: string): string | null {
  const text = input.trim();
  if (!text || text.length > bookmarkUrlMax || /\s/.test(text) || text.startsWith("/")) return null;
  // "localhost:3000" is a host and port, not a scheme: a scheme is never followed by a digit.
  const hasScheme = /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text);
  if (hasScheme && !/^https?:\/\//i.test(text)) return null;
  let url: URL;
  try { url = new URL(hasScheme ? text : `https://${text}`); } catch { return null; }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname || url.username || url.password) return null;
  // A bare word ("hello") is not an address: a host needs a dot, or is localhost or an IP literal.
  if (!url.hostname.includes(".") && url.hostname !== "localhost" && !url.hostname.startsWith("[")) return null;
  const href = url.href;
  return href.length > bookmarkUrlMax ? null : href;
}

/**
 * Whether an address may be shown in the frame. Never Harvest's own origin: with scripts and same-origin allowed, a page of the same origin could
 * lift its own sandbox and script the Harvest page around it, so such an address is offered in a new tab instead.
 */
export function framable(address: string, appOrigin: string): boolean {
  try { return new URL(address).origin !== new URL(appOrigin).origin; } catch { return false; }
}

/** The host shown as a tab title and a bookmark's default title. */
export function browserHost(address: string): string {
  try { return new URL(address).host; } catch { return address; }
}

/** The site's own icon, loaded by the person's browser (never fetched by Harvest). */
export function browserFavicon(address: string): string | null {
  try { const url = new URL(address); return `${url.protocol}//${url.host}/favicon.ico`; } catch { return null; }
}

/**
 * What the address field shows. The field's fixed https:// prefix stands for an https address, so the input holds only the rest; an http address
 * is shown whole, and the prefix hides whenever the text carries its own scheme (`typedScheme`), so a scheme never shows twice.
 */
export function addressFieldText(address: string | null): string {
  return address ? address.replace(/^https:\/\//i, "") : "";
}
/** Whether the typed text carries its own scheme (then the field hides its https:// prefix). */
export const typedScheme = (text: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(text.trim());

export const bookmarkTitleInput = z.string().trim().min(1).max(bookmarkTitleMax);
export const bookmarkUrlInput = z.string().max(bookmarkUrlMax).transform((value, context) => {
  const address = browserAddress(value);
  if (!address) { context.addIssue({ code: "custom", message: "address" }); return z.NEVER; }
  return address;
});
export const createBookmarkInput = z.strictObject({ url: bookmarkUrlInput, title: bookmarkTitleInput.optional() });
export const renameBookmarkInput = z.strictObject({ title: bookmarkTitleInput });

export type Bookmark = { id: string; title: string; url: string; position: number; createdAt: string };
export type BrowserState = { bookmarks: Bookmark[]; noticeDismissed: boolean };

export class BrowserApiError extends Error {
  constructor(readonly status: number) { super(`office browser request failed (${status})`); }
}

/** The screen's client for its own routes. */
export function browserApi(tenantId: string) {
  const base = `/api/workspaces/${tenantId}/office`;
  async function request<T>(path: string, method: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${base}${path}`, { method, cache: "no-store", headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body) });
    } catch { throw new BrowserApiError(0); }
    if (!response.ok) throw new BrowserApiError(response.status);
    return await response.json() as T;
  }
  return {
    add: (url: string, title?: string) => request<{ bookmark: Bookmark }>("/bookmarks", "POST", { url, ...(title ? { title } : {}) }).then((result) => result.bookmark),
    rename: (id: string, title: string) => request<{ bookmark: Bookmark }>(`/bookmarks/${id}`, "PATCH", { title }).then((result) => result.bookmark),
    remove: (id: string) => request<{ removed: boolean }>(`/bookmarks/${id}`, "DELETE"),
    dismissNotice: () => request<{ noticeDismissed: boolean }>("/browser-notice", "POST"),
  };
}
