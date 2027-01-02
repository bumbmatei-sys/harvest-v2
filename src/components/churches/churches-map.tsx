"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Church } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Map, MapControls, MapMarker, MarkerContent, useMap } from "@/components/ui/map";
import type { useMapStyle } from "@/components/map/use-map-style";
import type { ChurchMarks } from "@/server/church-directory";

/** Room round the fitted pins, more on the right where the zoom buttons lie over the map. */
const clearOfZoom = { top: 56, bottom: 56, left: 56, right: 80 };

export type Position = { latitude: number; longitude: number };
export type Narrowed = { denomination?: string; serviceDay?: number; language?: string; accessibility?: string[] };
export type Box = { west: number; south: number; east: number; north: number };
const world: Box = { west: -180, south: -85, east: 180, north: 85 };
const none: ChurchMarks = { points: [], clusters: [] };
/** Marks a camera move as ours, so it does not count as the person looking somewhere else. */
const ours = { automatic: true };

const wrap = (longitude: number) => ((((longitude + 180) % 360) + 360) % 360) - 180;

/** The churches' pins for what is in view, from the public map search. The area goes in the request body and is not kept. */
function Marks({ only, position, onOpen, onLook, found, narrowed, radiusKm }: { /** The chosen distance: the map shows that far around the person. */ radiusKm: number | null; only: Set<string> | null; position: Position | null; onOpen: (id: string) => void; /** The venues a typed search found: the map moves to show them. */ found: [number, number][] | null; /** The chosen filters, asked of the database with the area. */ narrowed: Narrowed; /** The person moved or zoomed the map: what is in view now. */ onLook: (area: Box) => void }) {
  const t = useTranslations("MyChurches");
  const { map } = useMap();
  const [marks, setMarks] = useState<ChurchMarks>(none);
  const fitted = useRef(false), asked = useRef(position);
  useEffect(() => { asked.current = position; }, [position]);
  const filters = useRef(narrowed), again = useRef<() => void>(null);
  const look = useRef(onLook);
  useEffect(() => { look.current = onLook; }, [onLook]);

  useEffect(() => {
    if (!map) return;
    let live = true, last = 0;
    async function read(area: Box) {
      const mine = ++last;
      const response = await fetch("/api/public/churches/map", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ area, name: null, ...filters.current }) }).catch(() => null);
      // A read that fails or is limited keeps the pins already shown.
      if (!response?.ok) return none;
      const found = await response.json() as ChurchMarks;
      if (live && mine === last) setMarks(found);
      return found;
    }
    function view(): Box {
      const bounds = map!.getBounds();
      const west = bounds.getWest(), east = bounds.getEast();
      return { south: Math.max(bounds.getSouth(), -90), north: Math.min(bounds.getNorth(), 90), ...(east - west >= 360 ? { west: -180, east: 180 } : { west: wrap(west), east: wrap(east) }) };
    }
    const inView = () => void read(view());
    again.current = inView;
    const looked = (event: { automatic?: boolean }) => { if (!event.automatic) look.current(view()); };
    // The first time, without the person's position, the map opens around the churches there are.
    async function start() {
      if (fitted.current || asked.current) { fitted.current = true; inView(); return; }
      const found = await read(world);
      const spots = [...found.points, ...found.clusters];
      // Only the run that is still current counts as having opened the map.
      if (!live) return;
      fitted.current = true;
      // The person may have asked for their own position while this was being read: the map stays with them.
      if (!spots.length || asked.current) return;
      const longitudes = spots.map((spot) => spot.longitude), latitudes = spots.map((spot) => spot.latitude);
      map!.fitBounds([[Math.min(...longitudes), Math.min(...latitudes)], [Math.max(...longitudes), Math.max(...latitudes)]], { padding: clearOfZoom, maxZoom: 13, duration: 0 }, ours);
      inView();
    }
    void start();
    map.on("moveend", inView);
    map.on("dragend", looked);
    map.on("zoomend", looked);
    return () => { live = false; map.off("moveend", inView); map.off("dragend", looked); map.off("zoomend", looked); };
    // The position is only where the map first opens (read from a ref); a later one moves the map, which reads again.
  }, [map]);

  useEffect(() => {
    if (map && position) map.easeTo({ center: [position.longitude, position.latitude], zoom: 12, duration: 300 }, ours);
  }, [map, position]);

  // A chosen distance brings all of it into view, so a church the list shows is on the map too.
  useEffect(() => {
    if (!map || !position || radiusKm === null) return;
    const north = radiusKm / 111.32, east = north / Math.max(Math.cos((position.latitude * Math.PI) / 180), 0.05);
    map.fitBounds([[position.longitude - east, Math.max(position.latitude - north, -85)], [position.longitude + east, Math.min(position.latitude + north, 85)]], { padding: 24, duration: 300 }, ours);
  }, [map, position, radiusKm]);

  // Changing a filter asks again for what is in view.
  const chosen = JSON.stringify(narrowed), lastChosen = useRef(chosen);
  useEffect(() => {
    filters.current = narrowed;
    if (lastChosen.current === chosen) return;
    lastChosen.current = chosen;
    again.current?.();
  }, [chosen, narrowed]);

  // A typed search that found churches brings them into view, never closer than street level. A drag or a search of this area does not.
  const target = found?.length ? JSON.stringify(found) : "";
  useEffect(() => {
    if (!map || !target) return;
    const points = JSON.parse(target) as [number, number][];
    const longitudes = points.map(([longitude]) => longitude), latitudes = points.map(([, latitude]) => latitude);
    map.fitBounds([[Math.min(...longitudes), Math.min(...latitudes)], [Math.max(...longitudes), Math.max(...latitudes)]], { padding: clearOfZoom, maxZoom: 14, duration: 300 }, ours);
  }, [map, target]);

  // While a search or a chip narrows the list, only those churches' own pins are drawn.
  const points = only ? marks.points.filter((point) => only.has(point.ministryId)) : marks.points;
  return <>
    {points.map((point) => <MapMarker key={`${point.ministryId}-${point.latitude}-${point.longitude}`} latitude={point.latitude} longitude={point.longitude}>
      <MarkerContent>
        <button type="button" aria-label={t("openChurch", { name: point.name })} onClick={() => onOpen(point.ministryId)} data-church-pin=""
          className="flex size-11 items-center justify-center rounded-full border-2 border-background bg-[var(--hv-tile-teal)] p-0.5 shadow-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
          <Avatar aria-hidden="true" className="size-full"><AvatarImage src={`/api/public/ministries/${point.ministryId}/profile/images/logo`} alt="" className="object-cover" />
            <AvatarFallback className="bg-[var(--hv-tile-teal)] text-[var(--hv-tile-fg)]"><Church className="size-5" /></AvatarFallback></Avatar>
        </button>
      </MarkerContent>
    </MapMarker>)}
    {!only && marks.clusters.map((cluster) => <MapMarker key={`${cluster.latitude}-${cluster.longitude}`} latitude={cluster.latitude} longitude={cluster.longitude}>
      <MarkerContent>
        <button type="button" aria-label={t("cluster", { count: cluster.count })} data-church-cluster=""
          onClick={() => map?.easeTo({ center: [cluster.longitude, cluster.latitude], zoom: map.getZoom() + 2, duration: 300 })}
          className="flex size-11 items-center justify-center rounded-full border-2 border-background bg-[var(--hv-tile-teal)] text-sm font-semibold text-[var(--hv-tile-fg)] shadow-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
          {cluster.count}
        </button>
      </MarkerContent>
    </MapMarker>)}
  </>;
}

/** Every listed church with a pin, on the street map. */
export default function ChurchesMap({ style, position, onError, ...marks }: { style: NonNullable<ReturnType<typeof useMapStyle>>; only: Set<string> | null; position: Position | null; onOpen: (id: string) => void; onLook: (area: Box) => void; found: [number, number][] | null; narrowed: Narrowed; radiusKm: number | null; onError: () => void }) {
  const t = useTranslations("MyChurches");
  return <Map style={style} creditFolded onError={onError} center={position ? [position.longitude, position.latitude] : [0, 20]} zoom={position ? 12 : 1}>
    <Marks {...marks} position={position} />
    <MapControls labels={{ zoomIn: t("zoomIn"), zoomOut: t("zoomOut") }} />
  </Map>;
}
