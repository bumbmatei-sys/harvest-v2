import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import messages from "../../messages/en.json";
import { formats } from "../../src/i18n/formats";
import { localDayKey, printableDay } from "../../src/lib/calendar-day";
import { inspectSource } from "../../scripts/source-guards";
import { Calendar } from "../../src/components/ui/calendar";
import { ReceiptDocument } from "../../src/components/giving/receipt-document";
import { RotaView } from "../../src/components/volunteers/rota";

// A calendar day reads the same in every time zone. CI runs this file again with TZ=Europe/Bucharest and America/Los_Angeles (`npm run test:zones`).
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

/** As the app draws it: in the ministry's or the person's zone (src/server/page-zone.ts). */
const draw = (node: ReactNode, timeZone = "UTC") => renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "en", messages, formats, timeZone } as unknown as ComponentProps<typeof NextIntlClientProvider>, node));

describe("a plain day", () => {
  it("prints and keys as the same day", () => {
    for (const day of ["2026-01-01", "2026-03-29", "2026-12-31"]) {
      const [year, month, date] = day.split("-").map(Number);
      expect(printableDay(day).toISOString().slice(0, 10)).toBe(day);
      expect(printableDay(new Date(year!, month! - 1, date!)).toISOString().slice(0, 10)).toBe(day);
      expect(localDayKey(new Date(year!, month! - 1, date!))).toBe(day);
    }
  });
  it("is drawn by the calendar under its own number, month, weekday and key", () => {
    const html = draw(createElement(Calendar, { mode: "single", defaultMonth: new Date(2026, 11, 1), selected: new Date(2026, 11, 1) }));
    expect(html).toContain("December 2026");
    expect(html).toMatch(/aria-label="Tuesday, December 1, 2026[^"]*"[^>]*>1<|data-day="2026-12-01"[^>]*aria-label="Tuesday, December 1, 2026[^"]*"[^>]*>1</);
    expect(html).toContain('data-day="2026-12-31"');
    expect(html).not.toContain('data-day="2026-11-30" data-selected-single="true"');
  });
  it("is the day on a receipt", () => {
    const entry = { id: "a", kind: "gift", date: "2026-12-01", amountCents: "2500", currency: "EUR", reversed: false };
    const html = draw(createElement(ReceiptDocument, { kind: "receipt", title: "1", date: "2026-12-01", ministry: { name: "Synthetic Chapel", address: null }, donorName: null,
      sections: [{ number: "1", currency: "EUR", totalCents: "2500", entries: [entry] }], message: "", footer: "", pdfHref: "#", back: { href: "#", label: "Back" }, footerHref: null, names: {} } as unknown as ComponentProps<typeof ReceiptDocument>));
    expect(html).toContain("Dec 1, 2026");
    expect(html).not.toContain("Nov 30, 2026");
  });
  it.each(["Pacific/Auckland", "Pacific/Honolulu"])("stays the same day on a receipt drawn for %s", (zone) => {
    const entry = { id: "a", kind: "gift", date: "2026-12-01", amountCents: "2500", currency: "EUR", reversed: false };
    const html = draw(createElement(ReceiptDocument, { kind: "receipt", title: "1", date: "2026-12-01", ministry: { name: "Synthetic Chapel", address: null }, donorName: null,
      sections: [{ number: "1", currency: "EUR", totalCents: "2500", entries: [entry] }], message: "", footer: "", pdfHref: "#", back: { href: "#", label: "Back" }, footerHref: null, names: {} } as unknown as ComponentProps<typeof ReceiptDocument>), zone);
    expect(html).toContain("Dec 1, 2026");
    expect(html).not.toContain("Nov 30, 2026");
    expect(html).not.toContain("Dec 2, 2026");
  });
  it("is the day on the serving rota", () => {
    const slot = { id: "s", roleId: "r", serviceDate: "2026-12-27", startsAt: "2026-12-27T08:00:00Z", endsAt: "2026-12-27T10:00:00Z", title: "Synthetic service", needed: 1, assignments: [], requests: [], version: 1 };
    const html = draw(createElement(RotaView, { days: [{ day: "2026-12-27", slots: [slot] }], view: "list", from: "2026-12-21", filtered: false, onClearSearch() {}, onEdit() {},
      context: { tenantId: "t", names: { users: {}, contacts: {} }, roster: { roles: [], slots: [slot], assignments: [], requests: [], availability: [], volunteers: [] }, me: "me", manage: false, timeZone: "UTC", act: async () => {} } } as unknown as ComponentProps<typeof RotaView>));
    expect(html).toContain("Sunday, December 27");
    expect(html).not.toContain("December 26");
  });
  it("is refused by the source check when printed from a local midnight", () => {
    const refused = (source: string) => inspectSource(source, "a.tsx").filter((found) => found.rule === "day").length;
    expect(refused("format.dateTime(dayDate(value), {})")).toBe(1);
    expect(refused("format.dateTime(fromIso(value), {})")).toBe(1);
    expect(refused("format.dateTime(new Date(year, month - 1, day), {})")).toBe(1);
    expect(refused("format.dateTime(new Date(`${iso}T00:00:00`), {})")).toBe(1);
    // The default zone is the ministry's or the person's, so a plain day names UTC.
    expect(refused("format.dateTime(printableDay(dayDate(value)), {})")).toBe(1);
    expect(refused('format.dateTime(printableDay(dayDate(value)), { timeZone: "UTC" }); format.dateTime(new Date(row.createdAt), {}); format.dateTime(new Date(`${iso}T12:00:00Z`), {})')).toBe(0);
  });
});
