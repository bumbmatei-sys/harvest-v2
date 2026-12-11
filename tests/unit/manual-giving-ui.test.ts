import { describe, expect, it } from "vitest";
import { addressLines, csvSample, giftStateMap, givingDestination, givingYears, recurrenceActive, recurrenceSummary, statementColumns, statementMatch, statementMappingFrom, type GivingEntry } from "../../src/lib/manual-giving";
import { navEntries } from "../../src/lib/navigation";

const entry = (id: string, rest: Partial<GivingEntry> = {}): GivingEntry => ({ id, kind: "gift", date: "2026-03-01", currency: "USD", amountCents: "1000", campaignId: null, fundraisingId: null,
  fundName: null, methodLabel: null, reference: null, correctionOf: null, reason: null, reversed: false, ...rest });

describe("manual giving screen helpers", () => {
  it("labels gifts recorded, refunded or corrected from their reversal", () => {
    const states = giftStateMap([entry("a"), entry("b", { reversed: true }), entry("c", { reversed: true }), entry("r1", { kind: "reversal", correctionOf: "b", reason: "refunded" }),
      entry("r2", { kind: "reversal", correctionOf: "c", reason: "wrong_amount" }), entry("d", { reversed: true })]);
    expect(Object.fromEntries(states)).toEqual({ a: "recorded", b: "refunded", c: "corrected", d: "corrected" });
  });
  it("lists gift years newest first and names a gift's destination", () => {
    expect(givingYears([entry("a", { date: "2025-12-31" }), entry("b", { date: "2026-01-01" }), entry("c", { kind: "reversal", date: "2027-01-01" })])).toEqual([2026, 2025]);
    const names = { campaigns: { c1: "Winter outreach" }, fundraising: { f1: "Christmas meals" } };
    expect(givingDestination(entry("a", { campaignId: "c1", fundName: "Building" }), names)).toBe("Winter outreach · Building");
    expect(givingDestination(entry("a", { fundraisingId: "f1" }), names)).toBe("Christmas meals");
    expect(givingDestination(entry("a"), names)).toBeNull();
  });
  it("prints the ministry address without empty parts", () => {
    expect(addressLines({ address1: "1 Main St", address2: null, city: "Springfield", region: null, postalCode: "12345", country: "US" })).toEqual(["1 Main St", "Springfield 12345", "US"]);
    expect(addressLines(null)).toEqual([]);
  });
  it("summarises recurring gifts per schedule", () => {
    const schedule = { id: "s1", contactId: null, supporterName: "Ann", amountCents: "5000", currency: "EUR", frequency: "monthly" as const, startsOn: "2026-01-01", endsOn: null };
    const summary = recurrenceSummary({ schedules: [schedule], occurrences: [
      { recurrenceId: "s1", dueOn: "2026-01-01", graceThrough: "2026-01-08", status: "settled", giftId: "g" },
      { recurrenceId: "s1", dueOn: "2026-02-01", graceThrough: "2026-02-08", status: "expected", giftId: null },
      { recurrenceId: "s1", dueOn: "2026-03-01", graceThrough: "2026-03-08", status: "due", giftId: null },
    ] }).get("s1")!;
    expect(summary.settled).toBe(1);
    expect(summary.expected.map((due) => due.dueOn)).toEqual(["2026-02-01"]);
    expect(summary.due?.dueOn).toBe("2026-03-01");
    expect(recurrenceActive({ endsOn: "2026-03-01" }, "2026-03-02")).toBe(false);
    expect(recurrenceActive({ endsOn: null }, "2026-03-02")).toBe(true);
  });
  it("maps statement columns once each, from a saved mapping or the header names", () => {
    const headers = ["Booked on", "Amount", "Currency", "Description", "Payer name", "Balance"];
    const guessed = statementColumns(headers, null);
    expect(guessed).toEqual(["date", "amount", "currency", "reference", "counterpartyName", null]);
    expect(statementMappingFrom(guessed, { dateFormat: "dmy", decimalSeparator: "," })).toEqual({ date: 0, amount: 1, currency: 2, reference: 3, counterpartyName: 4, dateFormat: "dmy", decimalSeparator: "," });
    expect(statementMappingFrom(["date", "date", "currency", "reference", "counterpartyName", null], { dateFormat: "iso", decimalSeparator: "auto" })).toBeNull();
    expect(statementColumns(headers, { date: 5, amount: 1, currency: 2, reference: 3, counterpartyName: 4 })).toEqual([null, "amount", "currency", "reference", "counterpartyName", "date"]);
  });
  it("reads CSV samples with quotes and sends the server's suggestion back as the match", () => {
    expect(csvSample('a,b\r\n"x, y","say ""hi"""\n1,2\n', 3)).toEqual([["x, y", 'say "hi"'], ["1", "2"]]);
    expect(statementMatch({ kind: "recurring", recurrenceId: "r", dueOn: "2026-01-01", confidence: "high", name: "Ann" })).toEqual({ kind: "recurring", recurrenceId: "r", dueOn: "2026-01-01" });
    expect(statementMatch({ kind: "person", contactId: "c", confidence: "medium" })).toEqual({ kind: "person", contactId: "c" });
    expect(statementMatch({ kind: "new_gift", confidence: "low" })).toEqual({ kind: "new_gift" });
  });
  it("puts the manual giving pages in the Giving group for owners and admins only, off with fundraising", () => {
    for (const id of ["gifts", "recurringGifts", "givingImport", "receiptSettings"]) {
      expect(navEntries.find((item) => item.id === id), id).toMatchObject({ group: "giving", permission: "giving:record", feature: "fundraising" });
    }
  });
});
