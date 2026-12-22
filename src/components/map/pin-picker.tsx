"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { LocateFixed, MapPin } from "lucide-react";

import { useWorldStyle } from "@/components/map/use-world-style";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Map, MapControls, MapMarker, MarkerContent, useMap } from "@/components/ui/map";
import { Spinner } from "@/components/ui/spinner";
import { phoneFormDialog } from "@/lib/phone-form";
import { parsePin, type Pin } from "@/lib/map-pin";
import { cn } from "@/lib/utils";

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
    if (map && pin && follow) map.easeTo({ center: [pin.longitude, pin.latitude], zoom: Math.max(map.getZoom(), 4), duration: 300 });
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
  const style = useWorldStyle();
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
      <DialogContent data-phone-form data-pin-picker="" className={cn("flex max-h-[90dvh] flex-col gap-3 overflow-y-auto sm:max-w-2xl", phoneFormDialog)} aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{name.trim() ? t("titleFor", { name: name.trim() }) : t("title")}</DialogTitle>
        </DialogHeader>
        <div className="relative min-h-64 flex-1 overflow-hidden rounded-lg border sm:h-80 sm:flex-none">
          <div className="absolute inset-0">
            {failed || style === null ? <p role="status" className="flex h-full items-center justify-center p-4 text-center text-sm text-muted-foreground">{t("mapUnavailable")}</p>
              : !style ? <div className="flex h-full items-center justify-center"><Spinner /></div>
              : <Map style={style} onError={() => setFailed(true)} center={value ? [value.longitude, value.latitude] : [0, 20]} zoom={value ? 4 : 0.5}>
                <PinEvents pin={pin} follow={follow} onTap={place} />
                {pin && <MapMarker longitude={pin.longitude} latitude={pin.latitude} draggable anchor="bottom" onDragEnd={({ lat, lng }) => place({ latitude: lat, longitude: lng })}>
                  <MarkerContent><MapPin aria-hidden="true" className="size-9 fill-primary text-primary-foreground drop-shadow" /></MarkerContent>
                </MapMarker>}
                <MapControls labels={{ zoomIn: t("zoomIn"), zoomOut: t("zoomOut") }} />
              </Map>}
          </div>
        </div>
        <Button type="button" variant="outline" className="min-h-11" disabled={locating} onClick={locate}>
          {locating ? <Spinner /> : <LocateFixed aria-hidden="true" />}{t("useMyLocation")}
        </Button>
        <div className="grid grid-cols-2 gap-3">
          {(["latitude", "longitude"] as const).map((key) => <Field key={key} data-invalid={typed && !pin}>
            <FieldLabel htmlFor={`pin-${key}`}>{t(key)}</FieldLabel>
            <Input id={`pin-${key}`} className="min-h-11" inputMode="text" dir="ltr" value={text[key]} aria-invalid={typed && !pin} onChange={(event) => type(key, event.target.value)} />
          </Field>)}
        </div>
        {(problem || (typed && !pin)) && <FieldError>{problem ?? t("invalid")}</FieldError>}
        <DialogFooter>
          {value && <Button type="button" variant="ghost" className="min-h-11 text-destructive sm:me-auto" onClick={() => onSave(null)}>{t("remove")}</Button>}
          <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>{t("cancel")}</Button>
          <Button type="button" className="min-h-11" disabled={!pin} onClick={() => pin && onSave(pin)}>{t("save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
