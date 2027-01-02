/** What reads a stored value back: a zod schema fits, and so does a plain check (which keeps the validation library out of most pages). */
export type Reads<T> = { safeParse: (value: unknown) => { success: true; data: T } | { success: false } };

/**
 * The filters and view a person chose on a list, kept for this tab (sessionStorage) so Back or a later visit starts where they left it (U01-09). Values are read
 * back through a schema, so a stale or edited entry is dropped rather than trusted. A convenience only: when storage is unavailable nothing is kept.
 */
export function rememberView(storage: Pick<Storage, "setItem" | "removeItem"> | undefined, key: string, value: unknown | null) {
  try {
    if (value === null || (typeof value === "object" && Object.keys(value as object).length === 0)) storage?.removeItem(`hv:view:${key}`);
    else storage?.setItem(`hv:view:${key}`, JSON.stringify(value));
  } catch { /* storage is a convenience only */ }
}
export function recallView<T>(storage: Pick<Storage, "getItem"> | undefined, key: string, schema: Reads<T>): T | null {
  try {
    const raw = storage?.getItem(`hv:view:${key}`);
    if (!raw) return null;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch { return null; }
}

/** A list's address query (filters, sort, page), kept so a link back to the list from a record can carry it. */
export function rememberQuery(storage: Pick<Storage, "setItem" | "removeItem"> | undefined, path: string, search: string) {
  rememberView(storage, `${path}#query`, { q: search.replace(/^\?/, "") });
}
const query: Reads<{ q: string }> = { safeParse: (value) => {
  const q = (value as { q?: unknown } | null)?.q;
  return typeof q === "string" && q.length <= 2000 ? { success: true, data: { q } } : { success: false };
} };
export function recallQuery(storage: Pick<Storage, "getItem">, path: string): string {
  return recallView(storage, `${path}#query`, query)?.q ?? "";
}
