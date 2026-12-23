import { describe, expect, it } from "vitest";
import { discoverOrder } from "@/lib/discover-taxonomy";
import { freeTabs } from "@/lib/navigation";
import { discoverEventTime } from "@/lib/discover-events";

describe("Discover's order and dates", () => {
  it("lists the title menu in the chips' order", () => {
    const pages = freeTabs.find((tab) => tab.id === "discover")!.sections[0]!.pages.map((page) => page.id);
    expect(pages).toEqual(["all", ...discoverOrder.map((id) => (id === "events" ? "event" : id))].slice(0, pages.length));
    expect(pages.slice(0, 4)).toEqual(["all", "course", "community", "product"]);
  });
  it("names the year only for another year's event", () => {
    const now = Date.parse("2026-12-23T12:00:00Z"), at = (day: string) => ({ startsAt: `${day}T10:00:00Z`, endsAt: `${day}T12:00:00Z`, timeZone: "UTC" });
    expect(discoverEventTime(at("2026-12-28"), "en-US", "en-US", "UTC", now)).toBe("10:00 AM – 12:00 PM");
    expect(discoverEventTime(at("2028-01-27"), "en-US", "en-US", "UTC", now)).toBe("Thu, Jan 27, 2028 · 10:00 AM – 12:00 PM");
  });
});
