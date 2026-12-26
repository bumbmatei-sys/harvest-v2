"use client";

import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import type { StyleSpecification } from "maplibre-gl";
import { streetStyle, themeMapColors } from "@/lib/map-style";
// The colours are read here, before the map itself (and its own import of this sheet) has loaded: without it here, every colour is the text colour.
import "@/components/ui/map.css";

/** The one PMTiles file, from configuration (a path on this origin, or our own tile address). */
const tiles = process.env.NEXT_PUBLIC_MAP_TILES;

/** Whether a street map is configured at all: known to the server too, so a screen can keep its place for the map from the first paint. */
export const streetsConfigured = Boolean(tiles);

/** The street map styled for the current theme and language. Undefined until the page is in the browser. */
export function useMapStyle() {
  const [style, setStyle] = useState<StyleSpecification>();
  const lang = useLocale().split("-")[0];
  useEffect(() => {
    const paint = () => setStyle(streetStyle({ tiles, colors: themeMapColors(), base: document.baseURI, lang }));
    paint();
    const observer = new MutationObserver(paint);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    return () => observer.disconnect();
  }, [lang]);
  return style;
}
