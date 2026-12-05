import { describe, expect, it } from "vitest";
import { dayDate, editable, groupByDay, ledgerQuery, signedCents } from "../../src/lib/ministry-ledger";
import { navEntries, phoneCreateKinds, resolveModeNavigation } from "../../src/lib/navigation";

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
