"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, LocateFixed, MapPin } from "lucide-react";

import { useMapStyle } from "@/components/map/use-map-style";
import { hasStreets } from "@/lib/map-style";
import { CardField, FieldCard } from "@/components/settings/field-card";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Map, MapControls, MapMarker, MarkerContent, useMap } from "@/components/ui/map";
import { Spinner } from "@/components/ui/spinner";
import { phoneFormDialog } from "@/lib/phone-form";
import { parsePin, type Pin } from "@/lib/map-pin";
import { cn } from "@/lib/utils";
import "@/components/settings/settings.css";

/** A tap on the map places the pin; typing or finding the position moves the view to it. */
function PinEvents({ pin, follow, onTap }: { pin: Pin | null; follow: number; onTap: (pin: Pin) => void }) {
  const { map } = useMap();
  useEffect(() => {
    if (!map) return;
    const tap = (event: { lngLat: { wrap: () => { lat: number; lng: number } } }) => {
      const { lat, lng } = event.lngLat.wrap();
      onTap({ latitude: lat, longitude: lng });
    };
    map.on("click", tap);
    return () => { map.off("click", tap); };
  }, [map, onTap]);
  useEffect(() => {
    if (map && pin && follow) map.easeTo({ center: [pin.longitude, pin.latitude], zoom: Math.max(map.getZoom(), 14), duration: 300 });
    // Only an explicit move of the view (typed or located), never a tap or drag.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, follow]);
  return null;
}

/**
 * Place a location's pin: tap the map or drag the pin, use this device's position (asked for only here, on tap), or type the coordinates.
 * No address is looked up anywhere. Full screen on a phone.
 */
export default function PinPicker({ name, value, onClose, onSave }: { name: string; value: Pin | null; onClose: () => void; onSave: (pin: Pin | null) => void }) {
  const t = useTranslations("MapPin");
  const style = useMapStyle();
  const [failed, setFailed] = useState(false), [locating, setLocating] = useState(false), [problem, setProblem] = useState<string | null>(null);
  const [text, setText] = useState({ latitude: value ? String(value.latitude) : "", longitude: value ? String(value.longitude) : "" });
  const [follow, setFollow] = useState(0);
  const pin = parsePin(text.latitude, text.longitude);
  const typed = text.latitude.trim() !== "" || text.longitude.trim() !== "";
  const place = (next: Pin) => { setProblem(null); setText({ latitude: next.latitude.toFixed(5), longitude: next.longitude.toFixed(5) }); };
  const type = (key: keyof Pin, next: string) => { setProblem(null); setText((current) => ({ ...current, [key]: next })); setFollow((n) => n + 1); };

  function locate() {
    setProblem(null);
    if (!("geolocation" in navigator)) { setProblem(t("locateFailed")); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => { setLocating(false); place(position.coords); setFollow((n) => n + 1); },
      () => { setLocating(false); setProblem(t("locateFailed")); },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent data-phone-form data-pin-picker="" showCloseButton={false} aria-describedby={undefined}
        className={cn("st-root flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg", phoneFormDialog, "max-lg:pt-[env(safe-area-inset-top)] max-lg:pb-[env(safe-area-inset-bottom)]")}>
        <header className="st-header">
          <button type="button" className="st-round" aria-label={t("back")} onClick={onClose}><span className="st-round-face"><ChevronLeft aria-hidden="true" className="size-6 rtl:rotate-180" /></span></button>
          <DialogTitle asChild><h1>{name.trim() || t("title")}</h1></DialogTitle>
        </header>
        <div className="st-main min-h-0 flex-1 overflow-y-auto">
          <div className="st-card st-group">
            <div className="relative h-72">
              {failed || (style && !hasStreets(style)) ? <p role="status" className="flex h-full items-center justify-center p-4 text-center text-sm">{t("mapUnavailable")}</p>
                : !style ? <div className="flex h-full items-center justify-center"><Spinner /></div>
                : <Map style={style} onError={() => setFailed(true)} center={value ? [value.longitude, value.latitude] : [0, 20]} zoom={value ? 14 : 0.5}>
                  <PinEvents pin={pin} follow={follow} onTap={place} />
                  {pin && <MapMarker longitude={pin.longitude} latitude={pin.latitude} draggable anchor="bottom" onDragEnd={({ lat, lng }) => place({ latitude: lat, longitude: lng })}>
                    <MarkerContent><MapPin aria-hidden="true" className="size-9 fill-primary text-primary-foreground drop-shadow" /></MarkerContent>
                  </MapMarker>}
                  <MapControls labels={{ zoomIn: t("zoomIn"), zoomOut: t("zoomOut") }} />
                </Map>}
            </div>
          </div>
          <FieldCard title={t("exactSpot")}>
            {(["latitude", "longitude"] as const).map((key) => <CardField key={key} label={t(key)}>{(id) =>
              <input id={id} inputMode="text" dir="ltr" value={text[key]} aria-invalid={typed && !pin} onChange={(event) => type(key, event.target.value)} />}</CardField>)}
          </FieldCard>
          {(problem || (typed && !pin)) && <p role="alert" className="st-note st-danger">{problem ?? t("invalid")}</p>}
          <div className="flex flex-col gap-2.5">
            <button type="button" className="st-button" disabled={locating} onClick={locate}>{locating ? <Spinner /> : <LocateFixed aria-hidden="true" className="size-4" />}{t("useMyLocation")}</button>
            <button type="button" className="st-button disabled:opacity-50" disabled={!pin} onClick={() => pin && onSave(pin)}>{t("save")}</button>
            {value && <button type="button" className="st-textbtn st-danger" onClick={() => onSave(null)}>{t("remove")}</button>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
