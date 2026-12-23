import { describe, expect, it } from "vitest";
import { resolveCompactPhone } from "@/lib/compact-phone-navigation";
import { discoverOrder, discoverTypeOrder } from "@/lib/discover-taxonomy";
import { freeTabs, resolveFreePhoneNavigation } from "@/lib/navigation";
import { discoverEventTime } from "@/lib/discover-events";

describe("Discover's order and dates", () => {
  it("lists the title menu in the chips' order", () => {
    const pages = freeTabs.find((tab) => tab.id === "discover")!.sections[0]!.pages.map((page) => page.id);
    expect(pages).toEqual(["all", ...discoverOrder.map((id) => (id === "events" ? "event" : id))].slice(0, pages.length));
    expect(pages.slice(0, 4)).toEqual(["all", "course", "community", "product"]);
  });
  it("lists the phone's title menu in that order, with no second way to All", () => {
    const hrefs = { all: "/discover", community: "/discover?type=community", course: "/discover?type=course", product: "/discover?type=product", event: "/discover?type=event" };
    const { nav, search } = resolveFreePhoneNavigation({ tab: "discover", signedIn: true, discover: { hrefs, active: "all" } });
    const menu = resolveCompactPhone({ mode: "personal", nav, search });
    const discover = [...menu.fixed, ...menu.tools].find((group) => group.id === "discover")!;
    expect(discover.pages.map((page) => page.id)).toEqual(["all", "course", "community", "product", "event"].filter((id) => discover.pages.some((page) => page.id === id)));
    expect(discover.pages.map((page) => page.id).slice(0, 4)).toEqual(["all", "course", "community", "product"]);
    expect(discover.pages.map((page) => page.id)).not.toContain("discoverCommunities");
    expect(discoverTypeOrder).toEqual(discoverOrder.filter((id) => id !== "events"));
  });
  it("names the year only for another year's event", () => {
    const now = Date.parse("2026-12-23T12:00:00Z"), at = (day: string) => ({ startsAt: `${day}T10:00:00Z`, endsAt: `${day}T12:00:00Z`, timeZone: "UTC" });
    expect(discoverEventTime(at("2026-12-28"), "en-US", "en-US", "UTC", now)).toBe("10:00 AM – 12:00 PM");
    expect(discoverEventTime(at("2028-01-27"), "en-US", "en-US", "UTC", now)).toBe("Thu, Jan 27, 2028 · 10:00 AM – 12:00 PM");
  });
});
