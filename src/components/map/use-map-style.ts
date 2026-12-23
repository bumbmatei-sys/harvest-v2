"use client";

import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import type { StyleSpecification } from "maplibre-gl";
import { streetStyle, themeMapColors } from "@/lib/map-style";

/** The one PMTiles file, from configuration (a path on this origin, or our own tile address). */
const tiles = process.env.NEXT_PUBLIC_MAP_TILES;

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
