/** Derived from Shadcn UI Kit item map-view1 (premium), registry retrieved 2026-12-22 (its components/ui/map.tsx). Approved by the founder, 2026-12-22. Kit code; local changes: docs/ui-sources.md. */
"use client";

import MapLibreGL, { type MarkerOptions } from "maplibre-gl";
import { PMTiles, Protocol } from "pmtiles";
import "maplibre-gl/dist/maplibre-gl.css";
import "./map.css";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Minus, Plus } from "lucide-react";

import { TileFile } from "@/lib/map-tile-file";
import { cn } from "@/lib/utils";

type MapContextValue = { map: MapLibreGL.Map | null; isLoaded: boolean };
const MapContext = createContext<MapContextValue | null>(null);

function useMap() {
  // Only ever rendered inside <Map>.
  return useContext(MapContext)!;
}

type MapProps = {
  children?: ReactNode;
  className?: string;
  /** The style of the map, from our own data. A new object replaces the current style. No outside map service is ever a default. */
  style: MapLibreGL.StyleSpecification;
  /** Called if the map cannot be shown (no WebGL, worker refused, or the tile file fails before anything was read): the screen keeps working without it. */
  onError?: () => void;
  /** A small preview starts with the credit folded into its (i): the words would cover much of it. */
  creditFolded?: boolean;
} & Omit<MapLibreGL.MapOptions, "container" | "style">;

/** Tiles are read by range from one PMTiles file; the library asks this handler for `pmtiles://` addresses. Registered once. */
let tilesReady = false;
function readTiles() {
  if (tilesReady) return;
  tilesReady = true;
  const protocol = new Protocol();
  MapLibreGL.addProtocol("pmtiles", (request, controller) => {
    // `pmtiles://<file>` for the file's description, then `pmtiles://<file>/z/x/y` for each tile.
    const url = request.url.slice("pmtiles://".length).replace(/\/\d+\/\d+\/\d+$/, "");
    if (!protocol.get(url)) protocol.add(new PMTiles(new TileFile(url)));
    return protocol.tile(request, controller);
  });
}

/** The credit is shown open, then folds into its (i) button after five seconds (the library already folds it on the first drag). */
const creditSeconds = 5;

function Map({ children, className, style, onError, creditFolded, ...props }: MapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [mapInstance, setMapInstance] = useState<MapLibreGL.Map | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const currentStyle = useRef(style);

  useEffect(() => {
    if (!containerRef.current) return;
    let map: MapLibreGL.Map;
    let fold: number | undefined;
    try {
      readTiles();
      map = new MapLibreGL.Map({
        container: containerRef.current,
        style: currentStyle.current,
        renderWorldCopies: false,
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
        ...props,
      });
    } catch {
      onError?.();
      return;
    }
    map.touchZoomRotate.disableRotation();
    // A tile file that cannot be read at all would leave an empty ground to place pins on. One failed tile after others were read takes nothing away.
    let read = false;
    map.on("sourcedata", (event) => { if (event.tile) read = true; });
    map.on("error", (event) => { if (!read && "sourceId" in event) onError?.(); });
    map.on("load", () => {
      setIsLoaded(true);
      fold = window.setTimeout(() => {
        const credit = map.getContainer().querySelector(".maplibregl-ctrl-attrib");
        credit?.classList.remove("maplibregl-compact-show");
        credit?.removeAttribute("open");
      }, creditFolded ? 0 : creditSeconds * 1000);
    });
    setMapInstance(map);
    return () => {
      window.clearTimeout(fold);
      map.remove();
      setIsLoaded(false);
      setMapInstance(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!mapInstance || currentStyle.current === style) return;
    currentStyle.current = style;
    mapInstance.setStyle(style);
  }, [mapInstance, style]);

  return (
    <MapContext.Provider value={{ map: mapInstance, isLoaded }}>
      <div ref={containerRef} className={cn("relative h-full w-full", className)} data-map="" data-map-loaded={isLoaded || undefined}>
        {mapInstance && children}
      </div>
    </MapContext.Provider>
  );
}

type MarkerContextValue = { marker: MapLibreGL.Marker };
const MarkerContext = createContext<MarkerContextValue | null>(null);

function useMarkerContext() {
  // Only ever rendered inside <MapMarker>.
  return useContext(MarkerContext)!;
}

type MapMarkerProps = {
  longitude: number;
  latitude: number;
  children: ReactNode;
  onDragEnd?: (lngLat: { lng: number; lat: number }) => void;
} & Omit<MarkerOptions, "element">;

function MapMarker({ longitude, latitude, children, onDragEnd, ...options }: MapMarkerProps) {
  const { map } = useMap();
  const [marker] = useState(() => new MapLibreGL.Marker({ ...options, element: document.createElement("div") }).setLngLat([longitude, latitude]));
  const dragEnd = useRef(onDragEnd);
  useEffect(() => { dragEnd.current = onDragEnd; });

  useEffect(() => {
    if (!map) return;
    const moved = () => dragEnd.current?.(marker.getLngLat().wrap());
    // A tap on the marker is not a tap on the map under it.
    const stop = (event: MouseEvent) => event.stopPropagation();
    marker.on("dragend", moved);
    marker.addTo(map);
    // A pin with its own button inside: the wrapper must not announce itself as a second control around it.
    if (!marker.isDraggable()) for (const name of ["role", "aria-label", "tabindex"]) marker.getElement().removeAttribute(name);
    marker.getElement().addEventListener("click", stop);
    return () => {
      marker.off("dragend", moved);
      marker.getElement().removeEventListener("click", stop);
      marker.remove();
    };
  }, [map, marker]);

  useEffect(() => { marker.setLngLat([longitude, latitude]); }, [marker, longitude, latitude]);

  return <MarkerContext.Provider value={{ marker }}>{children}</MarkerContext.Provider>;
}

type MarkerContentProps = { children: ReactNode; className?: string };

function MarkerContent({ children, className }: MarkerContentProps) {
  const { marker } = useMarkerContext();
  return createPortal(<div className={cn("relative cursor-pointer", className)}>{children}</div>, marker.getElement());
}

type MapControlsProps = { labels: { zoomIn: string; zoomOut: string }; className?: string };

function ControlGroup({ children }: { children: React.ReactNode }) {
  return (
    <div className="border-border bg-background [&>button:not(:last-child)]:border-border flex flex-col overflow-hidden rounded-md border shadow-sm [&>button:not(:last-child)]:border-b">
      {children}
    </div>
  );
}

function ControlButton({
  onClick,
  label,
  children,
  disabled = false,
}: {
  onClick: () => void;
  label: string;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      type="button"
      className={cn(
        "flex size-11 items-center justify-center transition-colors lg:size-9",
        "first:rounded-t-md last:rounded-b-md",
        "hover:bg-accent dark:hover:bg-accent/40",
        "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
        "disabled:pointer-events-none disabled:opacity-50",
      )}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

function MapControls({ labels, className }: MapControlsProps) {
  const { map } = useMap();
  const zoom = useCallback((step: number) => map?.zoomTo(map.getZoom() + step, { duration: 300 }), [map]);
  return (
    <div className={cn("absolute right-2 bottom-10 z-10 flex flex-col gap-1.5", className)}>
      <ControlGroup>
        <ControlButton onClick={() => zoom(1)} label={labels.zoomIn}><Plus className="size-4" /></ControlButton>
        <ControlButton onClick={() => zoom(-1)} label={labels.zoomOut}><Minus className="size-4" /></ControlButton>
      </ControlGroup>
    </div>
  );
}

export { Map, useMap, MapMarker, MarkerContent, MapControls };
