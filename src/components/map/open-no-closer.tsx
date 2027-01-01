"use client";

import { useEffect } from "react";
import type { VectorTileSource } from "maplibre-gl";

import { useMap } from "@/components/ui/map";

/** Further in than this past the file's deepest tiles there is nearly nothing to draw: the picture is bare ground. */
const beyondFile = 3;
/** What the map takes a source's depth to be until the file has said otherwise. */
const unread = 22;

/**
 * Opens no closer than the street file can draw. The depth is the file's own, read from the map's source: it is known before the first
 * tile is asked for, so nothing is drawn at the closer zoom first. Zooming further by hand stays possible.
 */
export function OpenNoCloser({ onLimit }: { onLimit?: (zoom: number) => void }) {
  const { map } = useMap();
  useEffect(() => {
    if (!map) return;
    const apply = () => {
      const depth = (map.getSource("streets") as VectorTileSource | undefined)?.maxzoom;
      if (depth === undefined || depth >= unread) return;
      map.off("sourcedata", apply);
      onLimit?.(depth + beyondFile);
      if (map.getZoom() > depth + beyondFile) map.jumpTo({ zoom: depth + beyondFile });
    };
    map.on("sourcedata", apply);
    apply();
    return () => { map.off("sourcedata", apply); };
  }, [map, onLimit]);
  return null;
}
