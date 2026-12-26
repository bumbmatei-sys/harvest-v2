import { z } from "zod";
import { budgetCategories, type BudgetCategory } from "./campaign-budget";

/**
 * Client-safe shapes and arithmetic for the Finance and Project budget screen (founder mockup docs/design/money/money-reference.html). Both views read
 * one set of figures per project: the budget read (plan, spent, raised) and the transaction read (gifts and expenses). Money is integer cents carried
 * as decimal strings; sums stay in BigInt.
 */

/** One row of a project's money: a gift or a gift reversal (signed positive or negative), or an expense (negative). */
export type MoneyTransaction = {
  id: string; kind: "gift" | "reversal" | "expense";
  /** The currency this row was recorded in; rows of different currencies are never added together. */
  currency: string;
  /** Signed: money in is positive, spending negative. */
  amountCents: string;
  date: string;
  /** The donor (gifts) or the description (expenses); empty when anonymous. */
  name: string;
  /** Payment method for gifts; the budget category key for expenses. */
  detail: string;
  reference: string | null; payee: string | null;
  /** Expenses carry a version (edit and void); gifts do not. */
  version: number | null; voidedAt: string | null;
};

export const moneyTransactionPage = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/),
  transactions: z.array(z.object({
    id: z.uuid(), kind: z.enum(["gift", "reversal", "expense"]), currency: z.string().regex(/^[A-Z]{3}$/), amountCents: z.string().regex(/^-?\d{1,19}$/), date: z.string(), name: z.string(), detail: z.string(),
    reference: z.string().nullable(), payee: z.string().nullable(), version: z.number().int().nullable(), voidedAt: z.string().nullable(),
  })),
});

export type MoneyFilter = "all" | "gifts" | "expenses";
export const moneyFilters: readonly MoneyFilter[] = ["all", "gifts", "expenses"];

export const isExpense = (row: MoneyTransaction) => row.kind === "expense";
export const isIncome = (row: MoneyTransaction) => !isExpense(row);

/** Newest first (date, then id for a stable order); voided expenses never appear in the list or the totals, only in "How totals work". */
export function visibleTransactions(rows: MoneyTransaction[], filter: MoneyFilter): MoneyTransaction[] {
  return rows.filter((row) => !row.voidedAt && (filter === "all" || (filter === "gifts" ? isIncome(row) : isExpense(row))))
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}
export const voidedTransactions = (rows: MoneyTransaction[]) => rows.filter((row) => row.voidedAt).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));

/** Percent of the plan spent, one decimal (the mockup's "47.2% of budget spent"); null with nothing planned. */
export function percentSpent(spentCents: string, plannedCents: string): number | null {
  const planned = BigInt(plannedCents);
  if (planned <= 0n) return null;
  return Number((BigInt(spentCents) * 1000n) / planned) / 10;
}
/** Bar fill, 0 to 100. Spending with nothing planned fills the bar (it is over budget). */
export function barFill(spentCents: string, plannedCents: string): number {
  const spent = BigInt(spentCents), planned = BigInt(plannedCents);
  if (spent <= 0n) return 0;
  if (planned <= 0n) return 100;
  return Math.min(100, Number((spent * 1000n) / planned) / 10);
}
export const overBy = (spentCents: string, plannedCents: string): string | null => {
  const over = BigInt(spentCents) - BigInt(plannedCents);
  return over > 0n ? over.toString() : null;
};
export const netFunds = (raisedCents: string, spentCents: string) => (BigInt(raisedCents) - BigInt(spentCents)).toString();

/** The live hints in the record sheets. `replacing` is the cents of the expense being edited (it leaves the total before the new amount joins). */
export const raisedAfterGift = (raisedCents: string, addCents: string) => (BigInt(raisedCents) + BigInt(addCents)).toString();
export const remainingAfterExpense = (remainingCents: string, addCents: string, replacing = "0") => (BigInt(remainingCents) + BigInt(replacing) - BigInt(addCents)).toString();

/** The categories a project shows under "Budget by category": every planned one plus any with spending, in the display order. */
export function shownCategories(categories: { category: BudgetCategory; plannedCents: string; spentCents: string; planned: boolean }[]) {
  const byKey = new Map(categories.map((entry) => [entry.category, entry]));
  return budgetCategories.filter((key) => { const entry = byKey.get(key); return entry && (entry.planned || BigInt(entry.spentCents) > 0n); }).map((key) => byKey.get(key)!);
}

/** Payment methods offered when recording a gift (free text on the ledger, "Ways to give" ids can come later). Keys are translated in the screen. */
export const giftMethods = ["bank_transfer", "cash", "check", "card", "other"] as const;
export type GiftMethod = typeof giftMethods[number];

/** The plan sheet's request: every category with an amount is kept, every blank existing one is removed. `version` is the current line version (null for a new line). */
export const planInput = z.object({
  set: z.array(z.object({ category: z.enum(budgetCategories), plannedCents: z.string().regex(/^(0|[1-9][0-9]{0,12})$/), version: z.number().int().min(1).nullable() }).strict()).max(budgetCategories.length),
  remove: z.array(z.object({ category: z.enum(budgetCategories), version: z.number().int().min(1) }).strict()).max(budgetCategories.length),
}).strict().refine((value) => new Set([...value.set, ...value.remove].map((entry) => entry.category)).size === value.set.length + value.remove.length);
export type PlanInput = z.output<typeof planInput>;

/** The mockup's money: no decimals for whole amounts ("$3,400"), two otherwise ("$3,400.50"), a true minus sign for negatives ("\u2212$340"). Without a currency the amount is plain, with no symbol. Bounded to 1e12 cents, so the number conversion is exact. */
export function wholeMoney(cents: string, currency: string | null, locale = "en"): string {
  const value = BigInt(cents), whole = value % 100n === 0n;
  const digits = { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 };
  const text = new Intl.NumberFormat(locale, currency ? { style: "currency", currency, ...digits } : digits).format(Number(value < 0n ? -value : value) / 100);
  return value < 0n ? `\u2212${text}` : text;
}

export type CurrencyFigures = { currency: string | null; raisedCents: string | null; spentCents: string; plannedCents: string; remainingCents: string };
/**
 * A project's figures, one entry per currency, never added together. Its own currency stands first and is left out only when nothing at all is in it
 * and another currency has something; a plan is always in the project's own currency.
 */
export function figuresByCurrency(own: CurrencyFigures, others: readonly { currency: string; raisedCents: string; spentCents: string }[]): CurrencyFigures[] {
  const rest = others.map((other) => ({ currency: other.currency, raisedCents: other.raisedCents, spentCents: other.spentCents, plannedCents: "0", remainingCents: (-BigInt(other.spentCents)).toString() }));
  const used = [own.raisedCents ?? "0", own.spentCents, own.plannedCents].some((cents) => BigInt(cents) !== 0n);
  return used || !rest.length ? [own, ...rest] : rest;
}
