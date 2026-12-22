import { describe, expect, it } from "vitest";
import { hasStreets, streetStyle, type MapColors } from "@/lib/map-style";

const colors = Object.fromEntries(["land", "water", "park", "road", "roadEdge", "building", "label", "halo"].map((name, index) => [name, `rgb(${index}, 1, 2)`])) as MapColors;
const origin = "https://app.example.test";

describe("the street map style", () => {
  it("reads tiles and fonts from our own origin only, with no sprite, icons or shops", () => {
    const style = streetStyle({ tiles: "/map/tiles/streets.pmtiles", colors, base: `${origin}/account`, lang: "en" });
    expect(style.sources.streets).toMatchObject({ type: "vector", url: `pmtiles://${origin}/map/tiles/streets.pmtiles` });
    expect(style.glyphs).toBe(`${origin}/map/fonts/{fontstack}/{range}.pbf`);
    expect(style.sprite).toBeUndefined();
    const ids = style.layers.map((layer) => layer.id);
    expect(ids).toEqual(expect.arrayContaining(["earth", "water", "roads_major", "roads_labels_major"]));
    expect(ids.filter((id) => /^(pois|address_label|roads_shields|roads_oneway|landcover)$/.test(id))).toEqual([]);
    expect(JSON.stringify(style.layers)).not.toContain("icon-image");
    // Every font the layers ask for is one we serve.
    expect([...JSON.stringify(style.layers).matchAll(/Noto Sans [A-Za-z]+/g)].map(([font]) => font).filter((font) => !/^Noto Sans (Regular|Medium)$/.test(font))).toEqual([]);
  });
  it("paints with the colours it is given", () => {
    const style = streetStyle({ tiles: "/streets.pmtiles", colors, base: `${origin}/account`, lang: "en" });
    const water = style.layers.find((layer) => layer.id === "water");
    expect(water?.paint).toMatchObject({ "fill-color": colors.water });
  });
  it("is a plain ground with no requests when no tile file is configured", () => {
    const style = streetStyle({ tiles: undefined, colors, base: `${origin}/account`, lang: "en" });
    expect(style.sources).toEqual({});
    expect(style.layers).toHaveLength(1);
    expect(style.glyphs).toBeUndefined();
    // The pin screen says the map is not available instead of showing this empty ground.
    expect(hasStreets(style)).toBe(false);
    expect(hasStreets(streetStyle({ tiles: "/streets.pmtiles", colors, base: origin, lang: "en" }))).toBe(true);
  });
});
