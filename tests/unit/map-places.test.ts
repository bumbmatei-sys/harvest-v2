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
  it("reads names only in the app's own languages, anything else as English", () => {
    const spied = vi.spyOn(Intl, "DisplayNames");
    for (const locale of ["aa", "bb-BB", "zz", "not a locale", "ro-RO"]) expect(placeFor({ city: "Valletta", country: "Malta", locale })).toMatchObject({ zoom: 14 });
    for (const [languages] of spied.mock.calls) expect(["en", "ro", "de", "es", "fr", "pt", "sw"]).toContain((languages as string[])[0]);
    spied.mockRestore();
  });
  it("falls back to the country, then to nothing", () => {
    expect(placeFor({ city: "Exampleton", country: "Malta" })).toMatchObject({ zoom: 5 });
    expect(placeFor({ city: "Exampleton", country: "Testland" })).toBeNull();
    expect(placeFor({ city: "", country: "" })).toBeNull();
    expect(() => placeFor({ city: "x".repeat(101), country: "Malta" })).toThrow();
  });
});
