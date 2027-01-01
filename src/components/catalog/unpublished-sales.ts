/**
 * Changes to a live item's sales page that are not published yet, kept on this device per person, ministry and item until they are published or discarded.
 * Each is read and written only under the person the page was drawn for, so a colleague on the same browser never sees another's words, and an old tab
 * never writes them where the next person looks. Signing out removes them, after asking (lib/sign-out). Each is kept with the version of the page it was
 * written on.
 */
import { unsavedPagePrefix } from "@/lib/sign-out-keys";

/** What was typed, with the "Look inside" pictures picked and not yet sent. */
export type Words<T> = { fields: T; sample?: string[] };
export type Unpublished<T> = Words<T> & { version: number; /** Words from an earlier page, still waiting for an answer. */ older?: Words<T> };
/** Whose, and of what. */
export type Kept = { person: string; tenant: string; item: string };
const own = (person: string) => `${unsavedPagePrefix}sales:${person}:`;
const key = ({ person, tenant, item }: Kept) => `${own(person)}${tenant}:${item}`;

/** False when the device could not keep it: the screen then holds the only copy. */
export function keepUnpublished<T>(where: Kept, kept: Unpublished<T> | null) {
  try {
    if (kept) localStorage.setItem(key(where), JSON.stringify(kept)); else localStorage.removeItem(key(where));
    return true;
  } catch { return false; }
}
export function unpublished<T>(where: Kept): Unpublished<T> | null {
  try {
    const kept = JSON.parse(localStorage.getItem(key(where)) ?? "null") as Unpublished<T> | null;
    return kept && typeof kept.version === "number" && kept.fields ? kept : null;
  } catch { return null; }
}
/** Whether this device holds any of this person's: signing out would remove them, so it asks first. */
export function hasUnpublished(person: string | null) {
  try { return Boolean(person) && Array.from({ length: localStorage.length }, (_, at) => localStorage.key(at)).some((name) => name?.startsWith(own(person!))); } catch { return false; }
}
