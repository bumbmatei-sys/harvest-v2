import { describe, expect, it } from "vitest";
import { barFill, figuresByCurrency, netFunds, overBy, percentSpent, planInput, raisedAfterGift, remainingAfterExpense, shownCategories, visibleTransactions, voidedTransactions, wholeMoney, type MoneyTransaction } from "../../src/lib/money-screen";

const row = (id: string, kind: MoneyTransaction["kind"], amountCents: string, date: string, voidedAt: string | null = null): MoneyTransaction =>
  ({ id, kind, currency: "USD", amountCents, date, name: id, detail: "", reference: null, payee: null, version: kind === "expense" ? 1 : null, voidedAt });

describe("figures by currency", () => {
  const own = { currency: "USD", raisedCents: "0", spentCents: "0", plannedCents: "0", remainingCents: "0" };
  const euros = { currency: "EUR", raisedCents: "37500", spentCents: "16500" };
  it("shows the other currency where the project's own has nothing, and every currency on its own where several have", () => {
    expect(figuresByCurrency(own, [euros])).toEqual([{ currency: "EUR", raisedCents: "37500", spentCents: "16500", plannedCents: "0", remainingCents: "-16500" }]);
    expect(figuresByCurrency({ ...own, raisedCents: "100" }, [euros]).map((of) => [of.currency, of.raisedCents])).toEqual([["USD", "100"], ["EUR", "37500"]]);
    // A plan is money of the project's own currency too.
    expect(figuresByCurrency({ ...own, plannedCents: "5000" }, [euros]).map((of) => of.currency)).toEqual(["USD", "EUR"]);
    expect(figuresByCurrency(own, [])).toEqual([own]);
  });
});

describe("money screen arithmetic", () => {
  it("matches the mockup's figures", () => {
    expect(percentSpent("340000", "1200000")).toBe(28.3);
    expect(percentSpent("0", "0")).toBeNull();
    expect(barFill("600", "500")).toBe(100);
    expect(barFill("100", "0")).toBe(100);
    expect(barFill("0", "0")).toBe(0);
    expect(barFill("125000", "500000")).toBe(25);
    expect(overBy("525000", "500000")).toBe("25000");
    expect(overBy("500000", "500000")).toBeNull();
    expect(netFunds("330000", "159000")).toBe("171000");
    expect(netFunds("1000", "3000")).toBe("-2000");
  });
  it("live hints: a gift adds to raised; an expense takes from remaining, giving back the amount it replaces", () => {
    expect(raisedAfterGift("330000", "10000")).toBe("340000");
    expect(remainingAfterExpense("841000", "400000")).toBe("441000");
    expect(remainingAfterExpense("441000", "300000", "400000")).toBe("541000");
  });
  it("money without decimals for whole amounts, a true minus for negatives", () => {
    expect(wholeMoney("340000", "USD")).toBe("$3,400");
    expect(wholeMoney("340050", "USD")).toBe("$3,400.50");
    expect(wholeMoney("-34000", "USD")).toBe("\u2212$340");
    expect(wholeMoney("340000", null)).toBe("3,400");
    expect(wholeMoney("-34050", null)).toBe("\u2212340.50");
    expect(wholeMoney("1200", "EUR", "de")).toBe("12\u00a0\u20ac");
  });
  it("lists newest first, never shows voided rows, and filters gifts (with corrections) and expenses", () => {
    const rows = [row("a", "gift", "100", "2026-12-10"), row("b", "expense", "-50", "2026-12-12"), row("c", "reversal", "-30", "2026-12-14"), row("d", "expense", "-9", "2026-12-15", "2026-12-16T00:00:00Z")];
    expect(visibleTransactions(rows, "all").map((r) => r.id)).toEqual(["c", "b", "a"]);
    expect(visibleTransactions(rows, "gifts").map((r) => r.id)).toEqual(["c", "a"]);
    expect(visibleTransactions(rows, "expenses").map((r) => r.id)).toEqual(["b"]);
    expect(voidedTransactions(rows).map((r) => r.id)).toEqual(["d"]);
  });
  it("shows planned categories and any with spending, in display order", () => {
    const entry = (category: "venue" | "other" | "travel_transport" | "accommodation", plannedCents: string, spentCents: string, planned: boolean) => ({ category, plannedCents, spentCents, planned });
    expect(shownCategories([entry("venue", "0", "0", false), entry("other", "0", "500", false), entry("accommodation", "100", "0", true), entry("travel_transport", "0", "0", false)]).map((c) => c.category)).toEqual(["accommodation", "other"]);
  });
  it("validates the plan request: known categories, no duplicates, whole cents", () => {
    expect(planInput.safeParse({ set: [{ category: "venue", plannedCents: "0", version: null }], remove: [{ category: "other", version: 2 }] }).success).toBe(true);
    expect(planInput.safeParse({ set: [{ category: "venue", plannedCents: "1", version: null }], remove: [{ category: "venue", version: 1 }] }).success).toBe(false);
    expect(planInput.safeParse({ set: [{ category: "nope", plannedCents: "1", version: null }], remove: [] }).success).toBe(false);
    expect(planInput.safeParse({ set: [{ category: "venue", plannedCents: "1.5", version: null }], remove: [] }).success).toBe(false);
  });
});
