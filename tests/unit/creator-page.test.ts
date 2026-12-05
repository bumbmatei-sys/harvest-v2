import { describe, expect, it } from "vitest";
import { creatorInitials, creatorTabs, creatorView } from "../../src/lib/creator-page";

const counts = { community: 1, course: 2, product: 0 };
describe("creator page values", () => {
  it("keeps only published text and https links, and writes one address line per place", () => {
    const view = creatorView({ name: " Grace Church ", counts, profile: { fields: { description: " A church. ", tradition: "Baptist", website: "https://grace.example.invalid", email: "hello@example.invalid",
      socialLinks: [{ label: "Videos", url: "https://videos.example.invalid" }, { label: "Bad", url: "http://plain.example.invalid" }, { label: "", url: "https://x.example.invalid" }],
      serviceTimes: ["Sunday 10:00", ""], logo: "/logo" }, locations: [{ name: "Main", address1: "1 High St", city: "Town", country: "UK", serviceTimes: ["Sunday 10:00"], mapsHref: "https://maps.example.invalid/q" }, { name: "", mapsHref: "x" }] } });
    expect(view).toMatchObject({ name: "Grace Church", description: "A church.", line: "Baptist", website: "https://grace.example.invalid", logo: "/logo", hasAbout: true,
      socials: [{ label: "Videos", url: "https://videos.example.invalid" }], serviceTimes: ["Sunday 10:00"] });
    expect(view.places).toEqual([{ key: "0-Main", name: "Main", label: "1 High St, Town, UK", serviceTimes: ["Sunday 10:00"], mapsHref: "https://maps.example.invalid/q" }]);
  });
  it("drops a javascript or http website and has no about for an empty profile", () => {
    expect(creatorView({ name: "A", counts, profile: { fields: { website: "javascript:alert(1)" } } }).website).toBeNull();
    expect(creatorView({ name: "A", counts, profile: null }).hasAbout).toBe(false);
  });
  it("lists All and each type that has items, with the type in the address", () => {
    expect(creatorTabs(counts, "t1")).toEqual([{ id: "all", count: 3, href: "/creators/t1" }, { id: "community", count: 1, href: "/creators/t1?type=community" }, { id: "course", count: 2, href: "/creators/t1?type=course" }]);
  });
  it("makes initials from the first two words", () => { expect(creatorInitials("Grace Community Church")).toBe("GC"); expect(creatorInitials("  ")).toBe("·"); });
});
