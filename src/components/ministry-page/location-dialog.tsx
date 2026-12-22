/** Derived from Shadcn UI Kit item dashboard-modal22 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Giving screens; reused for ministry page locations, 2026-12-05). Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { MapPin, Plus, Trash2 } from "lucide-react";

import { LazyPinPicker } from "@/components/map/pin-picker-lazy";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { VisibilityMenu } from "@/components/ministry-page/visibility-menu";
import { draftKey, locationIssues, ministryPageLimits as limits, type LocationDraft } from "@/lib/ministry-page";
import { phoneFormDialog } from "@/lib/phone-form";
import { cn } from "@/lib/utils";

type TextKey = "name" | "address1" | "address2" | "city" | "region" | "postalCode" | "country";
const max: Record<TextKey, number> = { name: limits.locationName, address1: limits.address, address2: limits.address, city: limits.city, region: limits.region, postalCode: limits.postalCode, country: limits.country };

/**
 * Add or edit one location, as the kit's set-up dialog: the place mark beside its name, the address, its service times, Primary and who sees it.
 * Nothing is sent from here: the location joins the page draft and is saved with the page (one version for the profile and its locations).
 * Full screen on a phone.
 */
export function LocationDialog({ location, onlyLocation, canPin, onClose, onDone }: { location: LocationDraft; onlyLocation: boolean; canPin: boolean; onClose: () => void; onDone: (location: LocationDraft) => void }) {
  const t = useTranslations("MinistryPage.locations"), pinText = useTranslations("MapPin");
  const [pinning, setPinning] = React.useState(false);
  const [draft, setDraft] = React.useState(location);
  const [times, setTimes] = React.useState(() => location.serviceTimes.map((value) => ({ key: draftKey(), value })));
  const [touched, setTouched] = React.useState(false);
  const current = { ...draft, serviceTimes: times.map((time) => time.value) };
  const issues = locationIssues(current);
  const set = (patch: Partial<LocationDraft>) => setDraft((d) => ({ ...d, ...patch }));

  function field(key: TextKey, className?: string) {
    const issue = touched ? issues[key] : undefined;
    return <Field data-invalid={issue !== undefined} className={className}>
      <FieldLabel htmlFor={`location-${key}`}>{t(`fields.${key}`)}</FieldLabel>
      <Input id={`location-${key}`} className="min-h-11 lg:min-h-9" maxLength={max[key]} value={draft[key]} aria-invalid={issue !== undefined}
        autoComplete={key === "postalCode" ? "postal-code" : key === "country" ? "country-name" : key === "address1" ? "address-line1" : key === "address2" ? "address-line2" : key === "city" ? "address-level2" : key === "region" ? "address-level1" : "off"}
        onChange={(event) => set({ [key]: event.target.value })} />
      {issue && <FieldError>{t(`issues.${issue}`)}</FieldError>}
    </Field>;
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setTouched(true);
    if (Object.keys(issues).length) return;
    onDone({ ...current, serviceTimes: current.serviceTimes.map((time) => time.trim()).filter(Boolean) });
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent data-phone-form className={cn("max-h-[90dvh] overflow-y-auto sm:max-w-lg", phoneFormDialog)} aria-describedby={undefined} data-location-dialog="">
        <form noValidate onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>{t(location.id || location.name ? "editTitle" : "addTitle")}</DialogTitle>
          </DialogHeader>

          <div className="flex items-end gap-4">
            <span className="bg-muted relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border">
              <MapPin aria-hidden="true" className="size-7 text-muted-foreground" />
            </span>
            {field("name", "min-w-0 flex-1")}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {field("address1", "sm:col-span-2")}
            {field("address2", "sm:col-span-2")}
            {field("city")}
            {field("postalCode")}
            {field("region")}
            {field("country")}
          </div>

          {canPin && <Button type="button" variant="outline" className="min-h-11 justify-between" data-location-pin="" onClick={() => setPinning(true)}>
            <span className="flex items-center gap-2"><MapPin aria-hidden="true" />{pinText("row")}</span>
            <span className="text-muted-foreground">{pinText(draft.latitude === null ? "none" : "placed")}</span>
          </Button>}
          {pinning && <LazyPinPicker name={draft.name} value={draft.latitude === null || draft.longitude === null ? null : { latitude: draft.latitude, longitude: draft.longitude }}
            onClose={() => setPinning(false)} onSave={(pin) => { set({ latitude: pin?.latitude ?? null, longitude: pin?.longitude ?? null }); setPinning(false); }} />}

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t("serviceTimes")}</legend>
            {times.map((time, index) => <div key={time.key} className="flex items-center gap-2">
              <Input aria-label={t("serviceTime", { number: index + 1 })} className="min-h-11 lg:min-h-9" maxLength={limits.serviceTime} value={time.value}
                placeholder={t("serviceTimePlaceholder")} onChange={(event) => setTimes((list) => list.map((item) => item.key === time.key ? { ...item, value: event.target.value } : item))} />
              <Button type="button" variant="ghost" size="icon" className="shrink-0 max-lg:size-11" aria-label={t("removeServiceTime", { number: index + 1 })}
                onClick={() => setTimes((list) => list.filter((item) => item.key !== time.key))}><Trash2 aria-hidden="true" /></Button>
            </div>)}
            <Button type="button" variant="outline" size="responsive" disabled={times.length >= limits.serviceTimes} onClick={() => setTimes((list) => [...list, { key: draftKey(), value: "" }])}>
              <Plus aria-hidden="true" />{t("addServiceTime")}
            </Button>
          </fieldset>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Field orientation="horizontal" className="min-h-11 w-auto">
              <Checkbox id="location-primary" checked={draft.primary} disabled={onlyLocation || location.primary} onCheckedChange={(checked) => set({ primary: !!checked })} />
              <FieldLabel htmlFor="location-primary" className="font-normal">{t("primary")}</FieldLabel>
            </Field>
            <VisibilityMenu field={t("visibilityField")} value={draft.visibility} onChange={(visibility) => set({ visibility })} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" onClick={onClose}>{t("cancel")}</Button>
            <Button type="submit" className="min-h-11 lg:min-h-9">{t("done")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
