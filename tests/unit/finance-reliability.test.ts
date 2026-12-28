import { describe, expect, it, vi } from "vitest";
import { budgetCurrencyOf, firstBudgetCurrency } from "../../src/lib/campaign-budget";
import { givingSchedule, MAX_SCHEDULE_STEPS } from "../../src/server/giving-recurrences";
import type { Transaction } from "../../src/db/client";

describe("budgetCurrencyOf fallback", () => {
  it("defaults to USD when no draft currency or fallback is supplied", () => {
    expect(budgetCurrencyOf(null)).toBe("USD");
  });

  it("uses the provided ministry fallback currency when there is no draft", () => {
    expect(budgetCurrencyOf(null, "EUR")).toBe("EUR");
    expect(budgetCurrencyOf(null, "GBP")).toBe("GBP");
    expect(budgetCurrencyOf(null, "RON")).toBe("RON");
  });

  it("prefers a supported draft currency over the fallback and rejects unsupported draft currencies", () => {
    expect(budgetCurrencyOf("GBP", "RON")).toBe("GBP");
    expect(budgetCurrencyOf("JPY", "EUR")).toBeNull();
  });

  it("picks the first supported currency from an ordered list or defaults to USD", () => {
    expect(firstBudgetCurrency([])).toBe("USD");
    expect(firstBudgetCurrency(["JPY", "EUR", "RON"])).toBe("EUR");
    expect(firstBudgetCurrency(["GBP", "RON"])).toBe("GBP");
  });
});

describe("givingSchedule iteration cap", () => {
  it("stops at MAX_SCHEDULE_STEPS for far-future date ranges", async () => {
    const schedule = {
      id: "00000000-0000-4000-8000-000000000001",
      tenantId: "00000000-0000-4000-8000-000000000002",
      contactId: null,
      supporterName: "Synthetic Donor",
      amountCents: 2500n,
      currency: "EUR",
      frequency: "weekly" as const,
      startsOn: "1900-01-01",
      endsOn: null,
      createdAt: new Date("2026-01-01T00:00:00Z"),
    };
    const tx = {
      select: () => ({ from: () => ({ where: () => ({ orderBy: vi.fn().mockResolvedValue([schedule]) }) }) }),
      execute: vi.fn().mockResolvedValue({ rows: [] }),
    } as unknown as Transaction;

    const result = await givingSchedule(tx, schedule.tenantId, "2099-12-31");
    expect(result.occurrences).toHaveLength(MAX_SCHEDULE_STEPS);
    expect(result.occurrences[0].dueOn).toBe("1900-01-01");
  });
});
