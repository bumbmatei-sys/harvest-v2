import { describe, expect, it } from "vitest";
import { addressLine, appleMapsLink, geoLink, googleMapsLink, mapsPlatform } from "@/lib/directions";

const church = { name: "Grace (North) Chapel", address: "1 Example Road, Exampleton", pin: { latitude: 10.5, longitude: 20.25 } };
const unpinned = { ...church, pin: null };

describe("directions", () => {
  it.each([["Mozilla/5.0 (Linux; Android 15)", 5, "android"], ["Mozilla/5.0 (iPhone; CPU iPhone OS 18)", 5, "apple"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5, "apple"], ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0, "other"], ["Mozilla/5.0 (Windows NT 10.0)", 0, "other"]] as const)(
    "reads %s with %i touch points as %s", (agent, touch, platform) => expect(mapsPlatform(agent, touch)).toBe(platform));
  it("sends the region and postal code when there is no pin, so a town that shares its name will not do", () => {
    const address = addressLine({ address1: "1 Example Road", address2: null, city: "Springfield", region: "North Shire", postalCode: "EX 1", country: "Testland" });
    expect(address).toBe("1 Example Road, Springfield, North Shire, EX 1, Testland");
    expect(new URL(googleMapsLink({ name: "Grace Chapel", address, pin: null })).searchParams.get("destination")).toBe(`Grace Chapel, ${address}`);
  });
  it("ends at the pin when there is one", () => {
    expect(geoLink(church)).toBe("geo:10.5,20.25?q=10.5,20.25(Grace%20%20North%20%20Chapel)");
    expect(new URL(appleMapsLink(church)).searchParams.get("daddr")).toBe("10.5,20.25");
    expect(new URL(googleMapsLink(church)).searchParams.get("destination")).toBe("10.5,20.25");
  });
  it("uses the name and address when there is none, and never a starting point", () => {
    expect(geoLink(unpinned)).toBe(`geo:0,0?q=${encodeURIComponent("Grace (North) Chapel, 1 Example Road, Exampleton")}`);
    for (const link of [appleMapsLink(unpinned), googleMapsLink(unpinned)]) {
      expect(decodeURIComponent(link.replace(/\+/g, " "))).toContain("1 Example Road, Exampleton");
      expect(link).not.toMatch(/saddr|origin=/);
    }
  });
});
