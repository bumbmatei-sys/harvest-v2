/**
 * One person's giving of one currency in one calendar year, as the yearly statement and the year file show it. `entries` are that year's lines (each on
 * the day it counts). A refund made this year of an earlier year's gift is not taken off this year's total, which is never negative: it stands on its
 * own in `refunds`. A gift of this year refunded in a later year keeps its amount here and is listed in `refundedLater`.
 */
export type YearEntry = { kind: "gift" | "reversal"; date: string; amountCents: string; reason: string | null; reversed: boolean; originalDate?: string | null; refundedOn?: string | null };
export type YearRefund = { amountCents: string; giftDate: string; refundedOn: string };

export function givingYear<T extends YearEntry>(entries: T[], year: number) {
  const start = `${year}-01-01`, end = `${year + 1}-01-01`;
  const earlier = (entry: T) => entry.kind === "reversal" && entry.reason === "refunded" && !!entry.originalDate && entry.originalDate < start;
  const lines = entries.filter((entry) => !earlier(entry));
  const refunds: YearRefund[] = entries.filter(earlier)
    .map((entry) => ({ amountCents: (-BigInt(entry.amountCents)).toString(), giftDate: entry.originalDate!, refundedOn: entry.date }));
  const refundedLater: YearRefund[] = entries.filter((entry) => entry.kind === "gift" && !!entry.refundedOn && entry.refundedOn >= end)
    .map((entry) => ({ amountCents: entry.amountCents, giftDate: entry.date, refundedOn: entry.refundedOn! }));
  // A gift counts unless it was taken back within its own year: corrected away, or refunded before the year ended.
  const giftCount = entries.filter((entry) => entry.kind === "gift" && (!entry.reversed || (!!entry.refundedOn && entry.refundedOn >= end))).length;
  const amountCents = lines.reduce((total, entry) => total + BigInt(entry.amountCents), 0n).toString();
  return { entries: lines, amountCents, giftCount, refunds, refundedLater };
}
