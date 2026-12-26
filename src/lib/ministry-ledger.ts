/** Client-safe shapes and helpers for the Income and expenses screen (server: src/server/ministry-ledger.ts). */
import { z } from "zod";

export type LedgerType = "income" | "expense";
export type LedgerEntry = {
  id: string;
  /** A gift's giver (null: anonymous), only for a reader of donors. */
  donorName?: string | null;
  /** Why a gift was taken back ("refunded" or a correction); null on other rows. */
  reason?: string | null;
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
  /** How a gift was given, as it was typed; null for an expense. */
  method?: string | null;
  version: number | null;
  voidedAt: string | null;
  /** When it was added to the ledger (the phone's Recent order). */
  createdAt?: string;
};
export type LedgerTotal = { currency: string; incomeCents: string; expenseCents: string; netCents: string };
const cents = z.string().regex(/^-?\d{1,19}$/);
const currency = z.string().regex(/^[A-Z]{3}$/);
/**
 * The chart figures sent with every list page, under the same filters as the totals: income and expenses per month (`YYYY-MM`, zero-filled over
 * the filtered period or the last 12 months) and expenses per category, each per currency. `currentMonth` is the database's current month.
 */
export const ledgerAggregates = z.object({
  monthly: z.array(z.object({ currency, month: z.string().regex(/^\d{4}-\d{2}$/), incomeCents: cents, expenseCents: cents }).strict()),
  categories: z.array(z.object({ currency, category: z.string().min(1).max(80), expenseCents: cents }).strict()),
  currentMonth: z.string().regex(/^\d{4}-\d{2}$/),
});
export type LedgerAggregates = z.output<typeof ledgerAggregates>;
export type LedgerMonth = LedgerAggregates["monthly"][number];
export type LedgerCategory = LedgerAggregates["categories"][number];
export type LedgerPage = { entries: LedgerEntry[]; count: number; totals: LedgerTotal[]; limit: number; offset: number } & LedgerAggregates;
export type LedgerFilters = { type?: LedgerType; from?: string; to?: string; category?: string; campaignId?: string };

export const LEDGER_PAGE_SIZE = 50;

/** A negative amount with the minus sign (−$800.00) rather than a hyphen, as the phone shows it. */
export const withMinus = (formatted: string) => formatted.replace(/^-/, "\u2212");

/** Money as it moves: gifts and reversals keep their own sign, expenses go out. */
export function signedCents(entry: Pick<LedgerEntry, "type" | "amountCents">): string {
  const value = BigInt(entry.amountCents);
  return (entry.type === "expense" ? -value : value).toString();
}

/** The query string for the list and the export (only the set filters; paging only for the list). */
export function ledgerQuery(filters: LedgerFilters, paging?: { offset: number; limit?: number }, q?: string, sort?: "recorded"): string {
  const params = new URLSearchParams();
  for (const key of ["type", "from", "to", "category", "campaignId"] as const) { const value = filters[key]; if (value) params.set(key, value); }
  if (q?.trim()) params.set("q", q.trim().slice(0, 100));
  if (sort) params.set("sort", sort);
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

/** The currency the charts open on: the one with the largest income plus expenses (a choice only; figures are never added across currencies). */
export function leadCurrency(totals: readonly LedgerTotal[]): string | null {
  let best: { currency: string; volume: bigint } | null = null;
  for (const total of totals) {
    const volume = abs(BigInt(total.incomeCents)) + abs(BigInt(total.expenseCents));
    if (!best || volume > best.volume) best = { currency: total.currency, volume };
  }
  return best?.currency ?? null;
}
const abs = (value: bigint) => value < 0n ? -value : value;

/** One currency's months, oldest first, as major units for the charts. */
export function monthlySeries(monthly: readonly LedgerMonth[], currency: string) {
  return monthly.filter((row) => row.currency === currency).map((row) => ({ month: row.month, income: Number(BigInt(row.incomeCents)) / 100, expenses: Number(BigInt(row.expenseCents)) / 100 }));
}

/** One currency's expense categories, largest first: the first `limit - 1` and the rest together as `other` when there are more than `limit`. */
export function categoryBars(categories: readonly LedgerCategory[], currency: string, limit = 6): { category: string | null; expenses: number }[] {
  const rows = categories.filter((row) => row.currency === currency).map((row) => ({ category: row.category as string | null, cents: BigInt(row.expenseCents) }));
  const kept = rows.length > limit ? rows.slice(0, limit - 1) : rows;
  const rest = rows.length > limit ? [{ category: null, cents: rows.slice(limit - 1).reduce((sum, row) => sum + row.cents, 0n) }] : [];
  return [...kept, ...rest].map((row) => ({ category: row.category, expenses: Number(row.cents) / 100 }));
}
