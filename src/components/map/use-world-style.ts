"use client";

import { useEffect, useState } from "react";
import type { StyleSpecification } from "maplibre-gl";
import { themeColor, worldStyle } from "@/lib/map-style";

/** The world outline styled for the current theme, loaded only by map screens. Undefined while loading, null if it cannot be loaded. */
export function useWorldStyle() {
  const [style, setStyle] = useState<StyleSpecification | null>();
  useEffect(() => {
    let live = true, observer: MutationObserver | undefined;
    void Promise.all([import("world-atlas/countries-50m.json"), import("topojson-client")]).then(([data, { feature }]) => {
      if (!live) return;
      const topology = data.default as unknown as Parameters<typeof feature>[0];
      const world = feature(topology, topology.objects.countries) as unknown as Parameters<typeof worldStyle>[0];
      const paint = () => setStyle(worldStyle(world, { water: themeColor("--background"), land: themeColor("--muted-foreground"), line: themeColor("--muted-foreground") }));
      paint();
      observer = new MutationObserver(paint);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    }).catch(() => { if (live) setStyle(null); });
    return () => { live = false; observer?.disconnect(); };
  }, []);
  return style;
}
