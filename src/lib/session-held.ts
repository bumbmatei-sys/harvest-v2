/**
 * A session that ends while someone is writing (docs/plans/lost-words.md, A13). The page is never thrown away. A save the person pressed waits while a
 * small window signs them in again with a code, and is then sent once more. A save that runs by itself never opens anything: a line says so, with a
 * "Sign in" button that opens the same window.
 */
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

let person: Promise<Who> | null = null;
/** Notes who the page belongs to, while the session is still good. An answer that says nothing is asked for again next time. */
export function rememberPerson() {
  person ??= whoIsSignedIn().then((who) => { if (who.kind === "unknown") person = null; return who; });
}
const remembered = async (): Promise<Who> => (await person) ?? { kind: "unknown" };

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
  const before = await remembered();
  waiting ??= open(before.kind === "in" ? before.email : null).finally(() => { waiting = null; });
  const back = await waiting;
  if (back) backAgain();
  return back;
}
export const isSamePerson = async (id: string) => { const before = await remembered(); return before.kind !== "in" || before.id === id; };

/**
 * What to do with a request answered 401. "again": send it once more. "stay": hand the answer back and keep the page. "leave": nothing here is anyone's to
 * lose (a visitor) or the session works and the route wants a fresher sign-in, so go to sign-in as before.
 */
export async function afterRefusal(write: boolean, quiet: boolean): Promise<"again" | "stay" | "leave"> {
  const before = await remembered();
  if (before.kind === "out") return "leave";
  // Already said so: a save that keeps retrying asks nobody anything.
  if (needed && quiet) return "stay";
  const now = await whoIsSignedIn();
  if (now.kind === "in") return await isSamePerson(now.id) ? "leave" : "stay";
  if (!write) return "stay";
  setNeeded(true);
  if (quiet) return "stay";
  return await signInAgain() ? "again" : "stay";
}
