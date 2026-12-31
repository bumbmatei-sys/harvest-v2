/**
 * Changes to a live item's sales page that are not published yet, kept on this device per ministry and item until they are published or discarded; signing
 * out removes them (lib/sign-out). Each is kept with the version of the page it was written on.
 */
import { unsavedPagePrefix } from "@/lib/sign-out-keys";

export type Unpublished<T> = { version: number; fields: T; /** Words from an earlier page, still waiting for an answer. */ older?: T };
const prefix = `${unsavedPagePrefix}sales:`;
const key = (tenant: string, item: string) => `${prefix}${tenant}:${item}`;

/** False when the device could not keep it: the screen then holds the only copy. */
export function keepUnpublished<T>(tenant: string, item: string, kept: Unpublished<T> | null) {
  try {
    if (kept) localStorage.setItem(key(tenant, item), JSON.stringify(kept)); else localStorage.removeItem(key(tenant, item));
    return true;
  } catch { return false; }
}
export function unpublished<T>(tenant: string, item: string): Unpublished<T> | null {
  try {
    const kept = JSON.parse(localStorage.getItem(key(tenant, item)) ?? "null") as Unpublished<T> | null;
    return kept && typeof kept.version === "number" && kept.fields ? kept : null;
  } catch { return null; }
}
/** Whether this device holds any: signing out would remove them, so it asks first (lib/sign-out). */
export function hasUnpublished() {
  try { return Array.from({ length: localStorage.length }, (_, at) => localStorage.key(at)).some((name) => name?.startsWith(prefix)); } catch { return false; }
}
