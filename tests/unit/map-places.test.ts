import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { placeFor } from "../../src/server/map-places";

describe("where the pin screen opens", () => {
  it.each([["Valletta", "Malta"], ["valletta", "MT"], ["  VALLETTA ", "malta"]])("finds %s, %s", (city, country) => {
    const place = placeFor({ city, country })!;
    expect(place.zoom).toBe(14);
    expect(place.latitude).toBeCloseTo(35.9, 1);
    expect(place.longitude).toBeCloseTo(14.51, 1);
  });
  it("ignores accents and reads a country in the person's language", () => {
    expect(placeFor({ city: "Brasov", country: "România", locale: "ro" })).toMatchObject({ zoom: 14 });
    expect(placeFor({ city: "Boston", country: "USA" })).toMatchObject({ zoom: 14 });
  });
  it("falls back to the country, then to nothing", () => {
    expect(placeFor({ city: "Exampleton", country: "Malta" })).toMatchObject({ zoom: 5 });
    expect(placeFor({ city: "Exampleton", country: "Testland" })).toBeNull();
    expect(placeFor({ city: "", country: "" })).toBeNull();
    expect(() => placeFor({ city: "x".repeat(101), country: "Malta" })).toThrow();
  });
});
