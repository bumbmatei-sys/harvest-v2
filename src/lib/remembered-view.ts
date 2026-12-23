import { z } from "zod";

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
export function recallView<T>(storage: Pick<Storage, "getItem"> | undefined, key: string, schema: z.ZodType<T>): T | null {
  try {
    const raw = storage?.getItem(`hv:view:${key}`);
    if (!raw) return null;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch { return null; }
}

/** The Income and expenses filters (src/lib/ministry-ledger.ts LedgerFilters). */
export const ledgerFiltersSchema = z.object({
  type: z.enum(["income", "expense"]).optional(), from: z.iso.date().optional(), to: z.iso.date().optional(),
  category: z.string().min(1).max(80).optional(), campaignId: z.uuid().optional(),
}).strict();

/** A list's address query (filters, sort, page), kept so a link back to the list from a record can carry it. */
export function rememberQuery(storage: Pick<Storage, "setItem" | "removeItem"> | undefined, path: string, search: string) {
  rememberView(storage, `${path}#query`, { q: search.replace(/^\?/, "") });
}
export function recallQuery(storage: Pick<Storage, "getItem">, path: string): string {
  return recallView(storage, `${path}#query`, z.object({ q: z.string().max(2000) }))?.q ?? "";
}
