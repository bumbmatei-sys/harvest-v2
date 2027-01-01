"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, LocateFixed, MapPin } from "lucide-react";

import { OpenNoCloser } from "@/components/map/open-no-closer";
import { useMapStyle } from "@/components/map/use-map-style";
import { hasStreets } from "@/lib/map-style";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Map, MapControls, useMap } from "@/components/ui/map";
import { Spinner } from "@/components/ui/spinner";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { phoneFormDialog } from "@/lib/phone-form";
import type { Pin } from "@/lib/map-pin";
import { cn } from "@/lib/utils";
import type { Place } from "@/server/map-places";
import "@/components/settings/settings.css";

/** A pin placed from further out than this would be a guess. */
const closeEnough = 12;
type View = Pin & { zoom: number };
const world: View = { latitude: 20, longitude: 0, zoom: 1 };
export type PinAddress = { address1: string; city: string; country: string };

/** The pin stays in the middle: the person moves the map under it, taps a spot to bring it there, or jumps to their own position. */
function PinEvents({ target, onMove, onPlace }: { target: View | null; onMove: (view: View) => void; onPlace: () => void }) {
  const { map } = useMap();
  useEffect(() => {
    if (!map) return;
    const moved = (event: { originalEvent?: unknown }) => {
      const { lat, lng } = map.getCenter().wrap();
      onMove({ latitude: lat, longitude: lng, zoom: map.getZoom() });
      if (event.originalEvent) onPlace();
    };
    const tap = (event: { lngLat: { wrap: () => { lat: number; lng: number } } }) => {
      // The tapped spot counts at once: saving while the map is still moving saves it, not the old middle.
      const { lat, lng } = event.lngLat.wrap();
      onPlace();
      onMove({ latitude: lat, longitude: lng, zoom: map.getZoom() });
      map.easeTo({ center: [lng, lat], duration: 300 });
    };
    map.on("moveend", moved);
    map.on("click", tap);
    return () => { map.off("moveend", moved); map.off("click", tap); };
  }, [map, onMove, onPlace]);
  useEffect(() => {
    if (map && target) map.easeTo({ center: [target.longitude, target.latitude], zoom: target.zoom, duration: 300 });
  }, [map, target]);
  return null;
}

/**
 * Place a location's pin on the street map. It opens on the saved pin, or else on the town of the saved address (from our own list: the address goes
 * to no one else). No coordinates are shown. This device's position is asked for only on tap. Full screen on a phone.
 */
export default function PinPicker({ name, address, value, onClose, onSave }: { name: string; address: PinAddress; value: Pin | null; onClose: () => void; onSave: (pin: Pin | null) => void }) {
  const t = useTranslations("MapPin"), locale = useLocale();
  const style = useMapStyle();
  const [start, setStart] = useState<View | null>(value ? { ...value, zoom: 16 } : null);
  const [view, setView] = useState<View | null>(start), [target, setTarget] = useState<View | null>(null), [chosen, setChosen] = useState(!!value);
  const [failed, setFailed] = useState(false), [located, setLocated] = useState<Pin | null>(null), [locating, setLocating] = useState(false), [problem, setProblem] = useState<string | null>(null);
  // The closest the street file can draw. Unknown until it is read, and then nothing below is lowered.
  const [limit, setLimit] = useState(22);
  const [place] = useState(() => () => { setProblem(null); setChosen(true); });
  const { city, country } = address;

  useEffect(() => {
    if (value) return;
    let live = true;
    const open = (at: View) => { if (live) { setStart((current) => current ?? at); setView((current) => current ?? at); } };
    fetch(`/api/account/places?${new URLSearchParams({ city, country, locale })}`)
      .then((response) => response.ok ? response.json() as Promise<{ place: Place | null }> : { place: null })
      .then(({ place: found }) => open(found ?? world))
      .catch(() => open(world));
    return () => { live = false; };
    // The pin screen opens once, on the address as it was then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function locate() {
    setProblem(null);
    if (!("geolocation" in navigator)) { setProblem(t("locateFailed")); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false); setChosen(true); setLocated({ latitude: coords.latitude, longitude: coords.longitude });
        setTarget({ latitude: coords.latitude, longitude: coords.longitude, zoom: Math.min(16, limit) });
      },
      () => { setLocating(false); setProblem(t("locateFailed")); },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  // Without a street map nobody places a pin by eye: only this device's own position can be saved then.
  const unavailable = failed || (!!style && !hasStreets(style));
  // A shallow file must never ask for a closer look than it opens at, or no pin could be saved.
  const needed = Math.min(closeEnough, limit);
  const chosenPin: Pin | null = unavailable ? located : chosen && view && view.zoom >= needed ? { latitude: view.latitude, longitude: view.longitude } : null;
  const tooFar = !unavailable && !!view && view.zoom < needed;
  const written = [address.address1, city, country].filter((part) => part.trim()).join(", ");
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent data-phone-form data-pin-picker="" showCloseButton={false} aria-describedby={undefined}
        className={cn("st-root flex h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg", phoneFormDialog, "max-lg:pt-0 max-lg:pb-[env(safe-area-inset-bottom)]")}>
        <DialogTitle className="sr-only">{name.trim() || t("title")}</DialogTitle>
        {/* The shared phone header with its curve; the dialog on a wide screen keeps the Settings header. */}
        <div className="phone-header-curve relative z-10 lg:hidden"><PhoneDetailHeader title={name.trim() || t("title")} backLabel={t("back")} onBack={onClose} /></div>
        <div className="max-lg:hidden">
          <header className="st-header">
            <button type="button" className="st-round" aria-label={t("back")} onClick={onClose}><span className="st-round-face"><ChevronLeft aria-hidden="true" className="size-6 rtl:rotate-180" /></span></button>
            <p aria-hidden="true" className="min-w-0 flex-1 truncate text-lg font-semibold">{name.trim() || t("title")}</p>
          </header>
        </div>
        <div className="relative min-h-0 flex-1">
          {unavailable ? <p role="status" className="flex h-full items-center justify-center p-4 text-center text-sm">{t("mapUnavailable")}</p>
            : !style || !start ? <div className="flex h-full items-center justify-center"><Spinner /></div>
            : <Map style={style} onError={() => setFailed(true)} center={[start.longitude, start.latitude]} zoom={start.zoom}>
              <PinEvents target={target} onMove={setView} onPlace={place} />
              <OpenNoCloser onLimit={setLimit} />
              <MapControls labels={{ zoomIn: t("zoomIn"), zoomOut: t("zoomOut") }} />
            </Map>}
          {!unavailable && start && <MapPin aria-hidden="true" data-center-pin="" className="pointer-events-none absolute top-1/2 left-1/2 size-10 -translate-x-1/2 -translate-y-[92%] fill-primary text-primary-foreground drop-shadow-md" />}
          {written && <p className="bg-card text-card-foreground pointer-events-none absolute inset-x-3 top-3 rounded-xl border px-3 py-2 text-center text-sm break-words shadow-sm" data-pin-address="">{written}</p>}
        </div>
        <div className="flex flex-col gap-1 p-4">
          {problem && <p role="alert" className="st-note st-danger">{problem}</p>}
          <Button type="button" className="min-h-12 w-full" disabled={!chosenPin}
            onClick={() => chosenPin && onSave(chosenPin)}>{tooFar ? t("zoomCloser") : t("save")}</Button>
          <button type="button" className="st-textbtn" disabled={locating} onClick={locate}>{locating ? <Spinner /> : <LocateFixed aria-hidden="true" className="size-4" />}{t("useMyLocation")}</button>
          {value && <button type="button" className="st-textbtn st-danger" onClick={() => onSave(null)}>{t("remove")}</button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
