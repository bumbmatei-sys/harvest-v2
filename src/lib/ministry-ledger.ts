/** Client-safe shapes and helpers for the Income and expenses screen (server: src/server/ministry-ledger.ts). */
export type LedgerType = "income" | "expense";
export type LedgerEntry = {
  id: string;
  type: LedgerType;
  kind: "gift" | "reversal" | "expense";
  date: string;
  category: string;
  campaignId: string | null;
  fundraisingId: string | null;
  correctionOf: string | null;
  currency: string;
  amountCents: string;
  note: string | null;
  version: number | null;
  voidedAt: string | null;
};
export type LedgerTotal = { currency: string; incomeCents: string; expenseCents: string; netCents: string };
export type LedgerPage = { entries: LedgerEntry[]; count: number; totals: LedgerTotal[]; limit: number; offset: number };
export type LedgerFilters = { type?: LedgerType; from?: string; to?: string; category?: string; campaignId?: string };

export const LEDGER_PAGE_SIZE = 50;

/** Money as it moves: gifts and reversals keep their own sign, expenses go out. */
export function signedCents(entry: Pick<LedgerEntry, "type" | "amountCents">): string {
  const value = BigInt(entry.amountCents);
  return (entry.type === "expense" ? -value : value).toString();
}

/** The query string for the list and the export (only the set filters; paging only for the list). */
export function ledgerQuery(filters: LedgerFilters, paging?: { offset: number; limit?: number }): string {
  const params = new URLSearchParams();
  for (const key of ["type", "from", "to", "category", "campaignId"] as const) { const value = filters[key]; if (value) params.set(key, value); }
  if (paging) { params.set("offset", String(paging.offset)); params.set("limit", String(paging.limit ?? LEDGER_PAGE_SIZE)); }
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** Entries grouped by their ledger day, in the order given (the server sorts newest first). */
export function groupByDay<T extends { date: string }>(entries: readonly T[]): { date: string; entries: T[] }[] {
  const groups: { date: string; entries: T[] }[] = [];
  for (const entry of entries) {
    const last = groups.at(-1);
    if (last?.date === entry.date) last.entries.push(entry); else groups.push({ date: entry.date, entries: [entry] });
  }
  return groups;
}

/** Only expenses that are not voided can change; gifts and corrections are read-only here. */
export const editable = (entry: Pick<LedgerEntry, "kind" | "voidedAt" | "version">) => entry.kind === "expense" && !entry.voidedAt && entry.version !== null;

/** A YYYY-MM-DD day as a local calendar date (no time zone shift). */
export function dayDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}
