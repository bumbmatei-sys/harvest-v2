import type { FeatureCollection } from "geojson";
import type { StyleSpecification } from "maplibre-gl";

/**
 * The map's own style, drawn from our own data with no outside service, key, sprite or font. Until the OpenStreetMap street file is in Harvest's
 * storage, this is a world outline (Natural Earth, public domain). Colours come from the theme tokens, so light and dark follow the app.
 */
export function worldStyle(world: FeatureCollection, colors: { water: Color; land: Color; line: Color }): StyleSpecification {
  return {
    version: 8,
    sources: { world: { type: "geojson", data: world, attribution: "Natural Earth" } },
    layers: [
      { id: "water", type: "background", paint: { "background-color": colors.water } },
      { id: "land", type: "fill", source: "world", paint: { "fill-color": colors.land, "fill-opacity": 0.22 } },
      { id: "borders", type: "line", source: "world", paint: { "line-color": colors.line, "line-width": 1 } },
    ],
  };
}

type Color = ["rgb", number, number, number];

/** A theme colour as the expression the map understands (tokens are written in colour spaces it cannot parse). Browser only. */
export function themeColor(token: string): Color {
  const probe = document.createElement("canvas");
  probe.width = probe.height = 1;
  const context = probe.getContext("2d", { willReadFrequently: true });
  if (!context) return ["rgb", 128, 128, 128];
  context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(token).trim() || "gray";
  context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return ["rgb", r, g, b];
}
