import { layers, LIGHT, type Flavor } from "@protomaps/basemaps";
import type { LayerSpecification, StyleSpecification } from "maplibre-gl";

/**
 * The street map's style: OpenStreetMap data as vector tiles in one PMTiles file on Harvest's own address, drawn in our own colours with our own
 * fonts. No outside tile, font or sprite service. Without a configured file the map is a plain land-coloured ground, and pins still work.
 */
export type MapColors = { land: string; water: string; park: string; road: string; roadEdge: string; building: string; label: string; halo: string };

export const mapCredit = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>';

// Shops, points of interest, house numbers, road shields, arrows and land cover are clutter here (and the first three would need icons).
const dropped = /^(pois|address_label|roads_oneway|roads_shields|landcover)$/;

function flavor(c: MapColors): Flavor {
  const colors = Object.fromEntries(Object.entries(LIGHT).filter(([, value]) => typeof value === "string").map(([key]) => {
    if (/label_halo|_halo$/.test(key)) return [key, c.halo];
    if (/label/.test(key)) return [key, c.label];
    if (/casing/.test(key)) return [key, c.roadEdge];
    if (/^(tunnel|bridges)_|^(other|minor_service|minor_a|minor_b|link|major|highway|pier|runway)$/.test(key)) return [key, c.road];
    if (/^(park|wood|scrub)_|^zoo$/.test(key)) return [key, c.park];
    if (key === "water") return [key, c.water];
    if (key === "buildings") return [key, c.building];
    if (/^(railway|boundaries)$/.test(key)) return [key, c.roadEdge];
    return [key, c.land];
  }));
  return { ...(colors as unknown as Flavor), regular: "Noto Sans Regular", bold: "Noto Sans Medium", italic: "Noto Sans Regular" };
}

export function streetStyle({ tiles, colors, base, lang }: { tiles: string | undefined; colors: MapColors; base: string; lang: string }): StyleSpecification {
  const { origin } = new URL(base);
  const ground: LayerSpecification = { id: "background", type: "background", paint: { "background-color": colors.land } };
  if (!tiles) return { version: 8, sources: {}, layers: [ground] };
  // Devanagari names ask for a second font family we do not ship; they use ours.
  const all = JSON.parse(JSON.stringify(layers("streets", flavor(colors), { lang })).replace(/Noto Sans Devanagari[^"]*/g, "Noto Sans Regular")) as LayerSpecification[];
  const drawn = all.filter((layer) => !dropped.test(layer.id));
  // The town dot under a locality name is an icon; there is no sprite, so only the name is drawn.
  for (const layer of drawn) if (layer.type === "symbol" && layer.layout) delete layer.layout["icon-image"];
  return {
    version: 8,
    glyphs: `${origin}/map/fonts/{fontstack}/{range}.pbf`,
    sources: { streets: { type: "vector", url: `pmtiles://${new URL(tiles, base)}`, attribution: mapCredit } },
    layers: drawn,
  };
}

/** Whether there is a street map to show. Without one the ground is empty, and nobody should place a pin on it by eye. */
export const hasStreets = (style: StyleSpecification) => "streets" in style.sources;

/** A CSS custom property (it may mix other tokens) as the plain colour the map understands. Browser only. */
export function themeColor(token: string): string {
  const probe = document.createElement("span");
  probe.style.color = `var(${token})`;
  document.body.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return value;
  context.fillStyle = "gray";
  context.fillStyle = value;
  context.fillRect(0, 0, 1, 1);
  const rgb = context.getImageData(0, 0, 1, 1).data.slice(0, 3);
  return `#${Array.from(rgb, (channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

export function themeMapColors(): MapColors {
  const color = (name: string) => themeColor(`--map-${name}`);
  return { land: color("land"), water: color("water"), park: color("park"), road: color("road"), roadEdge: color("road-edge"), building: color("building"), label: color("label"), halo: color("halo") };
}
