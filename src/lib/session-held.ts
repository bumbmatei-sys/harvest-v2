/**
 * A session that ends while someone is writing (docs/plans/lost-words.md, A13). Instead of leaving the page, the request waits: a small window asks the
 * person to sign in again elsewhere, and when the same person is back it is sent once more. The words stay where they are.
 */
let person: Promise<string | null> | null = null;
let open: (() => Promise<boolean>) | null = null, waiting: Promise<boolean> | null = null;

/** Who the browser is signed in as, or null. */
export async function signedInUser(): Promise<string | null> {
  try {
    const response = await fetch("/api/auth/get-session", { cache: "no-store" });
    const data = response.ok ? await response.json().catch(() => null) as { user?: { id?: string } } | null : null;
    return data?.user?.id ?? null;
  } catch { return null; }
}
/** Notes who the page belongs to, while the session is still good. */
export function rememberPerson() { person ??= signedInUser(); }
export function hostSignInAgain(next: typeof open) { open = next; }
/** True once the same person has signed in again. False where there is nothing to hold: a visitor, a session that still works, or "Not now". */
export async function heldForSignIn(): Promise<"back" | "no" | "leave"> {
  const before = await person;
  if (!before || !open || await signedInUser()) return "leave";
  waiting ??= open().finally(() => { waiting = null; });
  return await waiting ? "back" : "no";
}
export const isSamePerson = async (id: string) => id === await person;
