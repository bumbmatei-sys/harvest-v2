/**
 * A session that ends while someone is writing (docs/plans/lost-words.md, A13). The page is never thrown away. A save the person pressed waits while a
 * small window signs them in again with a code, and is then sent once more. A save that runs by itself never opens anything: a line says so, with a
 * "Sign in" button that opens the same window.
 */
import { pagePersonHeader } from "./page-person";

export type Who = { kind: "in"; id: string; email: string } | { kind: "out" } | { kind: "unknown" };
type Person = { id: string; email: string };

/** Who the browser is signed in as. A refused or failed answer (too many requests, no connection) is "not known", never "signed out". */
export async function whoIsSignedIn(): Promise<Who> {
  try {
    const response = await fetch("/api/auth/get-session", { cache: "no-store" });
    if (!response.ok) return { kind: "unknown" };
    const data = await response.json() as { user?: Person } | null;
    return data?.user ? { kind: "in", id: data.user.id, email: data.user.email } : { kind: "out" };
  } catch { return { kind: "unknown" }; }
}

// The server says whose the page is when it draws it; the question below is only for a page it could not say that about (signed in since).
let person: string | null = null, asking: Promise<void> | null = null;
// The first person known stays for the life of the page: the server draws the layout again on a refresh, with whoever is signed in by then.
export function setPagePerson(known: Person | null) { if (known && !person) { person = known.id; address = known.email; } }
let address: string | null = null;
export const pagePerson = () => person;
/** For the few requests sent without the shared request function. */
export const pageHeaders = (): Record<string, string> => person ? { [pagePersonHeader]: person } : {};
export function rememberPerson() {
  if (person) return;
  asking ??= whoIsSignedIn().then((who) => { asking = null; if (who.kind === "in") { person ??= who.id; address ??= who.email; } });
}
/** Not known is never the same person. */
export const isSamePerson = (id: string) => person !== null && person === id;

// Whether a save is waiting for the person to sign in: what the line shows.
let needed = false;
const listeners = new Set<() => void>();
export const signInNeeded = () => needed;
export function watchSignInNeeded(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function setNeeded(next: boolean) { if (needed !== next) { needed = next; listeners.forEach((listener) => listener()); } }

/** Sent on the window once the same person is back, so a save that runs by itself is made again. */
export const signedInAgain = "harvest-signed-in-again";
export function backAgain() {
  if (!needed) return;
  setNeeded(false);
  window.dispatchEvent(new Event(signedInAgain));
}

// Saves that run by themselves are marked while they run, so their requests open nothing.
let automatic = 0;
export async function quietly<T>(save: () => Promise<T>): Promise<T> {
  automatic++;
  try { return await save(); } finally { automatic--; }
}
export const savingByItself = () => automatic > 0;

let open: ((email: string | null) => Promise<boolean>) | null = null, waiting: Promise<boolean> | null = null;
export function hostSignInAgain(next: typeof open) { open = next; }
/** The window, from a press. True once the person is signed in again. */
export async function signInAgain(): Promise<boolean> {
  if (!open) return false;
  await asking;
  waiting ??= open(address).finally(() => { waiting = null; });
  const back = await waiting;
  if (back) backAgain();
  return back;
}

/**
 * What to do with a request answered 401. "again": send it once more. "stay": hand the answer back and keep the page. "leave": nothing here is anyone's to
 * lose (a visitor), or the person is signed in and the route still refuses a pressed request: it wants a fresher sign-in. `again` says it was sent again.
 */
export async function afterRefusal(write: boolean, quiet: boolean, again: boolean): Promise<"again" | "stay" | "leave"> {
  await asking;
  // Already said so: a save that keeps retrying asks nobody anything.
  if (needed && quiet) return "stay";
  const now = await whoIsSignedIn();
  // The same person is signed in: the refusal may be older than their sign-in, so it is sent once more before anything else is concluded.
  if (now.kind === "in" && (person === null || isSamePerson(now.id))) {
    if (!again) return "again";
    // A save that runs by itself never takes the page away.
    if (quiet) { setNeeded(true); return "stay"; }
    return "leave";
  }
  // A visitor has nothing to lose. A session that just ended, on a page nobody could name, is kept: nothing is sent for whoever signs in next.
  if (person === null && now.kind !== "unknown" && !write) return "leave";
  if (!write) return "stay";
  setNeeded(true);
  if (quiet) return "stay";
  return await signInAgain() ? "again" : "stay";
}

/** `fetch` for the screens that send their own requests: the page's person goes with it, and a 401 is dealt with as everywhere else. */
export async function heldFetch(url: string, init: RequestInit = {}, quiet = savingByItself(), write = (init.method ?? "GET") !== "GET"): Promise<{ response: Response; leave: boolean }> {
  for (let again = false; ; again = true) {
    const response = await fetch(url, { ...init, headers: { ...pageHeaders(), ...init.headers as Record<string, string> | undefined } });
    if (response.status !== 401) return { response, leave: false };
    const next = await afterRefusal(write, quiet, again);
    if (next === "again" && !init.signal?.aborted) continue;
    return { response, leave: next === "leave" };
  }
}

/** A read behind a screen with writing on it. A refusal keeps the screen and shows the line; nothing opens. */
export const heldRead = async (url: string, init: RequestInit = {}) => (await heldFetch(url, init, true, true)).response;
/** The same for a refresh that repeats: a kept refusal reads as "not now", so the refreshing carries on. */
export async function heldPoll(url: string, init: RequestInit = {}): Promise<Response> {
  const { response, leave } = await heldFetch(url, init, true, true);
  return response.status === 401 && !leave ? new Response(null, { status: 503 }) : response;
}
