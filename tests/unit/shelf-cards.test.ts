import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import messages from "../../messages/en.json";
import { CardPrice } from "../../src/components/catalog/card-price";
import { Price } from "../../src/components/communities/phone/products";
import { ShelfAction } from "../../src/components/communities/shelf-action";
import { openCardPrice, type LandingPrice } from "../../src/lib/catalog-landing";
import type { ShelfItem } from "../../src/server/community-shelf";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

const provider = { locale: "en", messages: messages as never, timeZone: "UTC", children: null };
const draw = (node: ReactNode) => renderToStaticMarkup(createElement(NextIntlClientProvider, provider, node));
const euro: LandingPrice = { currency: "EUR", cents: 4900, oldCents: null, saleEndsAt: null };
/** A shelf item exactly as the server sends it to a member. */
const item = (price: LandingPrice | null, enrolled = false, kind: "course" | "download" = "course"): ShelfItem => ({ id: "i1", kind, slug: "leading-prayer", title: "Leading prayer", summary: "",
  visibility: "listed", featured: false, enrolled, ...openCardPrice(price) });
const card = (one: ShelfItem) => draw(createElement(CardPrice, { paid: one.paid, owned: one.enrolled }));

describe("a community's shelf cards while selling is closed", () => {
  it("says Free only where it is free, and never an amount", () => {
    expect(card(item(null))).toContain(">Free<");
    expect(card(item(euro))).toContain(">Not open yet<");
    expect(card(item(euro))).not.toMatch(/Free|49/);
    expect(card(item(euro, true))).toBe("");
  });
  it("says the same on the phone's cards: no price line for someone who has it", () => {
    const phone = (one: ShelfItem) => draw(createElement(Price, { item: one }));
    expect(phone(item(euro))).toContain(">Not open yet<");
    expect(phone(item(euro))).not.toMatch(/49/);
    expect(phone(item(euro, true))).toBe("");
    expect(phone(item(null))).not.toContain("Not open yet");
    expect(phone(item(null, true))).not.toContain("Not open yet");
  });
  it("offers to start or get only what is free, and goes on for someone who has it", () => {
    for (const kind of ["course", "download"] as const) {
      expect(draw(createElement(ShelfAction, { item: item(null, false, kind) }))).toMatch(/<button/);
      const priced = draw(createElement(ShelfAction, { item: item(euro, false, kind) }));
      expect(priced).not.toMatch(/<button/);
      expect(priced).toContain("Details");
      expect(draw(createElement(ShelfAction, { item: item(euro, true, kind) }))).toContain(kind === "course" ? "Continue" : "Open");
    }
  });
});
