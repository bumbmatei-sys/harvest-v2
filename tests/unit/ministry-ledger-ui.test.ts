import { describe, expect, it } from "vitest";
import { categoryBars, dayDate, editable, groupByDay, leadCurrency, ledgerAggregates, ledgerQuery, monthlySeries, signedCents } from "../../src/lib/ministry-ledger";
import { navEntries, phoneCreateKinds, resolveModeNavigation } from "../../src/lib/navigation";

describe("ledger chart helpers", () => {
  const total = (currency: string, incomeCents: string, expenseCents: string) => ({ currency, incomeCents, expenseCents, netCents: "0" });
  it("opens the charts on the currency with the most money moved, never mixing currencies", () => {
    expect(leadCurrency([])).toBeNull();
    expect(leadCurrency([total("EUR", "9000", "0"), total("USD", "40000", "84550")])).toBe("USD");
    expect(leadCurrency([total("EUR", "-5000", "100"), total("USD", "300", "0")])).toBe("EUR");
  });
  it("keeps one currency's months and converts cents to major units", () => {
    const monthly = [{ currency: "EUR", month: "2026-02", incomeCents: "1050", expenseCents: "0" }, { currency: "USD", month: "2026-02", incomeCents: "1", expenseCents: "2" }];
    expect(monthlySeries(monthly, "EUR")).toEqual([{ month: "2026-02", income: 10.5, expenses: 0 }]);
  });
  it("keeps the largest categories and groups the rest of the same currency as other", () => {
    const rows = ["A", "B", "C", "D", "E", "F"].map((category, index) => ({ currency: "EUR", category, expenseCents: String(600 - index * 100) }));
    expect(categoryBars([...rows, { currency: "USD", category: "Z", expenseCents: "99900" }], "EUR", 5)).toEqual([
      { category: "A", expenses: 6 }, { category: "B", expenses: 5 }, { category: "C", expenses: 4 }, { category: "D", expenses: 3 }, { category: null, expenses: 3 },
    ]);
    expect(categoryBars(rows.slice(0, 5), "EUR", 5)).toHaveLength(5);
  });
  it("parses the chart figures strictly", () => {
    const valid = { monthly: [{ currency: "EUR", month: "2026-02", incomeCents: "-100", expenseCents: "0" }], categories: [], currentMonth: "2026-12" };
    expect(ledgerAggregates.parse(valid)).toEqual(valid);
    expect(ledgerAggregates.safeParse({ ...valid, currentMonth: "2026-12-01" }).success).toBe(false);
    expect(ledgerAggregates.safeParse({ ...valid, monthly: [{ ...valid.monthly[0], incomeCents: 1 }] }).success).toBe(false);
  });
});

describe("ledger screen helpers", () => {
  it("signs expenses as money out and keeps gift and reversal signs", () => {
    expect(signedCents({ type: "expense", amountCents: "2500" })).toBe("-2500");
    expect(signedCents({ type: "income", amountCents: "1200" })).toBe("1200");
    expect(signedCents({ type: "income", amountCents: "-1200" })).toBe("-1200");
  });
  it("builds a query with only the set filters, and paging for the list", () => {
    expect(ledgerQuery({})).toBe("");
    expect(ledgerQuery({ type: "expense", from: "2026-01-01", to: "2026-01-31", category: "Rent & bills" })).toBe("?type=expense&from=2026-01-01&to=2026-01-31&category=Rent+%26+bills");
    expect(ledgerQuery({ campaignId: "c" }, { offset: 50 })).toBe("?campaignId=c&offset=50&limit=50");
  });
  it("groups consecutive entries by day in the server's order", () => {
    const groups = groupByDay([{ date: "2026-02-02", id: 1 }, { date: "2026-02-02", id: 2 }, { date: "2026-02-01", id: 3 }]);
    expect(groups.map((group) => [group.date, group.entries.length])).toEqual([["2026-02-02", 2], ["2026-02-01", 1]]);
  });
  it("lets only open expenses change", () => {
    expect(editable({ kind: "expense", voidedAt: null, version: 1 })).toBe(true);
    expect(editable({ kind: "expense", voidedAt: "2026-02-01T00:00:00Z", version: 2 })).toBe(false);
    expect(editable({ kind: "gift", voidedAt: null, version: null })).toBe(false);
  });
  it("reads a ledger day as a local calendar date", () => {
    const date = dayDate("2026-03-09");
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2026, 2, 9]);
  });
});

describe("ledger navigation", () => {
  const viewer = (role: string, features: ("fundraising")[] = ["fundraising"]) =>
    resolveModeNavigation({ tenantId: "t", role, pathname: "/workspaces/t/giving/ledger", features, mode: "operations" }).groups.flatMap((group) => group.items.map((item) => item.id));
  it("shows Income and expenses after Fundraising to the finance role only, and never with fundraising off", () => {
    const ids = viewer("owner");
    expect(ids.indexOf("ledger")).toBe(ids.indexOf("fundraising") + 1);
    expect(viewer("admin")).toContain("ledger");
    expect(viewer("member")).not.toContain("ledger");
    expect(viewer("owner", [])).not.toContain("ledger");
    expect(navEntries.find((entry) => entry.id === "ledger")?.path).toBe("/giving/ledger");
  });
  it("offers an expense in the phone + menu through the page's own dialog", () => {
    expect(phoneCreateKinds.find((kind) => kind.id === "expense")).toMatchObject({ entryId: "ledger", path: "/giving/ledger", intent: "expense", permission: "giving:record" });
  });
});
