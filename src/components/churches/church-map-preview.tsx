"use client";

import { useMemo, useState } from "react";
import { MapPin } from "lucide-react";

import { OpenNoCloser } from "@/components/map/open-no-closer";
import { useMapStyle } from "@/components/map/use-map-style";
import { Map } from "@/components/ui/map";
import { hasStreets } from "@/lib/map-style";

/** A still piece of the street map around the church's public pin; a tap starts directions. Nothing at all without a street map to show. */
export default function ChurchMapPreview({ latitude, longitude, label, onDirections }: { latitude: number; longitude: number; label: string; onDirections: () => void }) {
  const style = useMapStyle();
  const [failed, setFailed] = useState(false);
  // Town names would sit right under the pin of this small picture: the streets are what it shows.
  const streets = useMemo(() => style && { ...style, layers: style.layers.filter((layer) => !layer.id.startsWith("places_")) }, [style]);
  if (!streets || !hasStreets(streets) || failed) return null;
  return <div className="relative h-40 border-b" data-church-map="">
    <Map style={streets} interactive={false} center={[longitude, latitude]} zoom={16} creditFolded onError={() => setFailed(true)}>
      <OpenNoCloser />
    </Map>
    <MapPin aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 size-9 -translate-x-1/2 -translate-y-[92%] fill-primary text-primary-foreground drop-shadow-md" />
    {/* The credit under the map stays its own link. */}
    <button type="button" aria-label={label} onClick={onDirections} className="absolute inset-x-0 top-0 bottom-9 z-10 cursor-pointer outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset" />
  </div>;
}
