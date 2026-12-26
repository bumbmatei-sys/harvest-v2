/**
 * Client-side shapes and helpers for the manual giving screens (Gifts, Recurring, Import, receipts and statements, the person's Giving tab).
 * The server owns every figure (src/server/giving-history.ts, giving-receipts.ts, giving-recurrences.ts, giving-statements.ts); these helpers only
 * label and group what it returns.
 */

import type { YearRefund } from "./giving-year";

/** One ledger row of a person's giving history (src/server/giving-history.ts GivingEntry). */
export type GivingEntry = {
  id: string;
  kind: "gift" | "reversal";
  date: string;
  currency: string;
  amountCents: string;
  campaignId: string | null;
  fundraisingId: string | null;
  fundName: string | null;
  methodLabel: string | null;
  reference: string | null;
  correctionOf: string | null;
  reason: string | null;
  reversed: boolean;
};
export type GivingTotal = { currency: string; amountCents: string };
export type DonorHistory = { entries: GivingEntry[]; totals: GivingTotal[]; firstGiftDate: string | null; lastGiftDate: string | null; count: number; activeCount: number };

/** A gift's state as the screens show it: recorded, refunded (reversed with the refund reason) or corrected (any other reversal). */
export type GiftState = "recorded" | "refunded" | "corrected";
export const giftStates: readonly GiftState[] = ["recorded", "refunded", "corrected"];

/** The state of each gift among `entries`, from the reversal that points at it (when that reversal is among the entries) or the server's flag. */
export function giftStateMap(entries: readonly Pick<GivingEntry, "id" | "kind" | "correctionOf" | "reason" | "reversed">[]): Map<string, GiftState> {
  const reversals = new Map(entries.filter((entry) => entry.kind === "reversal" && entry.correctionOf).map((entry) => [entry.correctionOf!, entry.reason]));
  const states = new Map<string, GiftState>();
  for (const entry of entries) {
    if (entry.kind !== "gift") continue;
    const reason = reversals.get(entry.id);
    states.set(entry.id, reason === "refunded" ? "refunded" : reason !== undefined || entry.reversed ? "corrected" : "recorded");
  }
  return states;
}

/** Names for a gift's destination, by id: outreach campaigns and fundraising campaigns (only those the viewer may read). */
export type GivingNames = { campaigns: Record<string, string>; fundraising: Record<string, string> };
/** Where a gift went: its fundraising campaign, outreach campaign and fund name, as one line; null for a general gift with none. */
export function givingDestination(entry: Pick<GivingEntry, "fundraisingId" | "campaignId" | "fundName">, names: GivingNames): string | null {
  const parts = [entry.fundraisingId ? names.fundraising[entry.fundraisingId] : null, entry.campaignId ? names.campaigns[entry.campaignId] : null, entry.fundName];
  return parts.filter(Boolean).join(" · ") || null;
}

/** Calendar years with at least one gift, newest first (the person's Statement actions). */
export function givingYears(entries: readonly Pick<GivingEntry, "kind" | "date">[]): number[] {
  return [...new Set(entries.filter((entry) => entry.kind === "gift").map((entry) => Number(entry.date.slice(0, 4))))].sort((a, b) => b - a);
}

/** The ministry block of a receipt or statement (src/server/giving-receipts.ts receiptHeader). */
export type ReceiptMinistry = {
  name: string;
  address: { address1: string | null; address2: string | null; city: string | null; region: string | null; postalCode: string | null; country: string | null } | null;
};
export type GiftReceipt = { ministry: ReceiptMinistry; message: string; footer: string; number: string; donorName: string | null; /** The donor's People record, when the gift names one. */ donorId?: string | null; gift: GivingEntry };
export type GivingStatement = {
  ministry: ReceiptMinistry; message: string; footer: string; year: number; donorName: string;
  statements: { number: string; currency: string; amountCents: string; giftCount: number; entries: GivingEntry[]; refunds: YearRefund[]; refundedLater: YearRefund[] }[];
};

/** The ministry's postal address as display lines (empty parts left out). */
export function addressLines(address: ReceiptMinistry["address"]): string[] {
  if (!address) return [];
  return [address.address1, address.address2, [address.city, address.region, address.postalCode].filter(Boolean).join(" "), address.country]
    .filter((line): line is string => Boolean(line && line.trim()));
}

export const recurrenceFrequencies = ["weekly", "monthly", "quarterly", "yearly"] as const;
export type RecurrenceFrequency = typeof recurrenceFrequencies[number];
export type RecurrenceSchedule = {
  id: string; contactId: string | null; supporterName: string | null; amountCents: string; currency: string;
  frequency: RecurrenceFrequency; startsOn: string; endsOn: string | null;
};
export type RecurrenceOccurrence = { recurrenceId: string; dueOn: string; graceThrough: string; status: "due" | "expected" | "settled"; giftId: string | null };
export type RecurrenceList = { schedules: RecurrenceSchedule[]; occurrences: RecurrenceOccurrence[] };

/** Per schedule: how many due dates were settled by a gift, how many are past their grace days with no gift, and the open (due) one if any. */
export function recurrenceSummary(list: RecurrenceList) {
  const summary = new Map<string, { settled: number; expected: RecurrenceOccurrence[]; due: RecurrenceOccurrence | null; last: RecurrenceOccurrence | null }>();
  for (const schedule of list.schedules) summary.set(schedule.id, { settled: 0, expected: [], due: null, last: null });
  for (const occurrence of list.occurrences) {
    const row = summary.get(occurrence.recurrenceId);
    if (!row) continue;
    if (occurrence.status === "settled") row.settled++;
    else if (occurrence.status === "expected") row.expected.push(occurrence);
    else row.due = occurrence;
    if (!row.last || occurrence.dueOn > row.last.dueOn) row.last = occurrence;
  }
  return summary;
}

/** True while the schedule still runs on `today` (no end date, or an end date not before today). */
export const recurrenceActive = (schedule: Pick<RecurrenceSchedule, "endsOn">, today: string) => !schedule.endsOn || schedule.endsOn >= today;

/** Statement import: the five columns the server maps (src/server/giving-statement-csv.ts) and its date and decimal formats. */
export const statementFields = ["date", "amount", "currency", "reference", "counterpartyName"] as const;
export type StatementField = typeof statementFields[number];
export const statementDateFormats = ["iso", "dmy", "mdy"] as const;
export const statementDecimalSeparators = ["auto", ".", ","] as const;
export type StatementMapping = Record<StatementField, number> & { dateFormat: typeof statementDateFormats[number]; decimalSeparator: typeof statementDecimalSeparators[number] };

/** The column chosen for each field, from a per-column choice list (CRM import style: one select per column). Null until every field has exactly one column. */
export function statementMappingFrom(columns: readonly (StatementField | null)[], formats: Pick<StatementMapping, "dateFormat" | "decimalSeparator">): StatementMapping | null {
  const picked: Partial<Record<StatementField, number>> = {};
  for (const [index, field] of columns.entries()) {
    if (!field) continue;
    if (picked[field] !== undefined) return null;
    picked[field] = index;
  }
  if (statementFields.some((field) => picked[field] === undefined)) return null;
  return { ...(picked as Record<StatementField, number>), ...formats };
}
/** The per-column choices for a saved mapping (or a guess from the header names when there is none). */
export function statementColumns(headers: readonly string[], saved: Partial<StatementMapping> | null): (StatementField | null)[] {
  const columns: (StatementField | null)[] = headers.map(() => null);
  if (saved) {
    for (const field of statementFields) {
      const index = saved[field];
      if (typeof index === "number" && index >= 0 && index < headers.length) columns[index] = field;
    }
    return columns;
  }
  const guesses: [StatementField, RegExp][] = [["date", /date|booked|datum|data/i], ["amount", /amount|sum|value|suma|betrag/i], ["currency", /currency|ccy|moneda|w[aä]hrung/i],
    ["reference", /reference|ref|description|details|memo/i], ["counterpartyName", /name|payer|counterparty|from|sender/i]];
  for (const [field, pattern] of guesses) {
    const index = headers.findIndex((header, position) => columns[position] === null && pattern.test(header));
    if (index >= 0) columns[index] = field;
  }
  return columns;
}

/** The first rows of a CSV for the mapping samples (a small reader: quoted cells, doubled quotes, CR LF). The server parses the file itself. */
export function csvSample(text: string, rows = 4): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length && out.length <= rows; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (char === '"') quoted = false; else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = ""; out.push(row); row = [];
    } else cell += char;
  }
  if ((cell || row.length) && out.length <= rows) { row.push(cell); out.push(row); }
  return out.slice(1, rows + 1);
}

export type StatementSuggestion =
  | { kind: "recurring"; recurrenceId: string; dueOn: string; confidence: "high" | "medium" | "low"; name?: string; contactId?: string | null; supporterName?: string | null }
  | { kind: "person"; contactId: string; confidence: "high" | "medium" | "low"; name?: string }
  | { kind: "new_gift"; confidence: "high" | "medium" | "low" };
export type StatementRow = { id: string; giftDate: string; amountCents: string; currency: string; reference: string | null; counterpartyName: string | null; expiresAt: string; suggestion: StatementSuggestion };
export type StatementPage = { page: number; hasMore: boolean; /** Every line still waiting, on all pages. */ total: number; rows: StatementRow[] };

/** A match staff choose in the import review instead of the suggestion (the server re-checks both, PR #491). */
export type StatementChoice = { kind: "choose_person"; contactId: string } | { kind: "choose_recurring"; recurrenceId: string };

/** The match a confirmation sends for a row: the server's suggestion as it stands (it re-checks it), or a plain gift. */
export function statementMatch(suggestion: StatementSuggestion) {
  if (suggestion.kind === "recurring") return { kind: "recurring" as const, recurrenceId: suggestion.recurrenceId, dueOn: suggestion.dueOn };
  if (suggestion.kind === "person") return { kind: "person" as const, contactId: suggestion.contactId };
  return { kind: "new_gift" as const };
}
