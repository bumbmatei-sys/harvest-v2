import { describe, expect, it } from "vitest";
import { catalogCardPrice, displayPrice, formatMoney, landingCurrencies, landingInput, saleEndDay } from "../../src/lib/catalog-landing";
import { formatCents, fundraisingCurrencies } from "../../src/lib/fundraising";
import { formatCurrency, formatMinor } from "../../src/lib/money";
import { currencyOptions } from "../../src/lib/campaign-wizard-form";

const plain = (text: string | null | undefined) => text?.replace(/ /g, " ");

describe("money formatting (shared helper)", () => {
  it("writes the Romanian leu as an amount then lei, in Romanian and English", () => {
    for (const locale of ["ro", "ro-RO", "en", "en-GB", "en-US"]) expect(plain(formatMoney(4900, "RON", locale))).toBe("49 lei");
    expect(plain(formatMoney(1250, "RON", "en"))).toBe("12.50 lei");
    expect(plain(formatMoney(1250, "RON", "ro"))).toBe("12,50 lei");
    expect(plain(formatCents("123456750", "RON", "en"))).toBe("1,234,567.50 lei");
    expect(plain(formatCents("123456750", "RON", "ro"))).toBe("1.234.567,50 lei");
    expect(plain(formatCurrency(-49, "RON", "en", { maximumFractionDigits: 0 }))).toBe("-49 lei");
    expect(plain(formatMinor(4999, "RON", "en", { maximumFractionDigits: 0 }))).toBe("50 lei");
    // The space is non-breaking, so "49 lei" never wraps on a card.
    expect(formatMoney(4900, "RON")).toBe("49 lei");
  });
  it("leaves every other currency to Intl", () => {
    expect(formatMoney(4900, "EUR")).toBe("€49");
    expect(formatMoney(2950, "USD")).toBe("$29.50");
    expect(formatMoney(4900, "GBP", "en-GB")).toBe("£49");
    expect(formatCents("4900", "EUR", "en")).toBe("€49.00");
  });
  it("lets RON be chosen wherever a currency is chosen", () => {
    expect(landingCurrencies).toContain("RON");
    expect(fundraisingCurrencies).toContain("RON");
    expect(currencyOptions).toContain("RON");
    expect(landingInput.safeParse({ version: 0, price: { cents: 4900, currency: "RON" } }).success).toBe(true);
  });
});

describe("card prices (the landing page's own price rule)", () => {
  const sale = { currency: "RON" as const, cents: 2900, oldCents: 4900, saleEndsAt: "2026-12-12T18:00:00.000Z" };
  it("shows Free, a plain price, or the sale price with the original and the last day", () => {
    expect(displayPrice(null)).toBeNull();
    expect(catalogCardPrice(null)).toMatchObject({ paid: false, priceLabel: "Free" });
    expect(displayPrice({ currency: "EUR", cents: 4900, oldCents: null, saleEndsAt: null })).toEqual({ price: "€49", oldPrice: null, saleEndsAt: null, saleEnds: null });
    const shown = displayPrice(sale);
    expect(plain(shown?.price)).toBe("29 lei");
    expect(plain(shown?.oldPrice)).toBe("49 lei");
    expect(shown?.saleEnds).toBe("12 Dec");
    expect(plain(catalogCardPrice(sale).priceLabel)).toBe("29 lei");
  });
  it("writes the sale's last day first in the display time zone", () => {
    expect(saleEndDay("2026-12-12T18:00:00.000Z")).toBe("12 Dec");
    expect(saleEndDay("2026-12-12T18:00:00.000Z", "en-US")).toBe("12 Dec");
    expect(saleEndDay("2026-12-12T18:00:00.000Z", "ro")).toBe("12 dec.");
    expect(saleEndDay("2026-12-12T23:30:00.000Z", "en", "Europe/Bucharest")).toBe("13 Dec");
  });
});
