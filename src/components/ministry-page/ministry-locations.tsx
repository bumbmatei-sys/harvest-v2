/** Derived from Shadcn UI Kit item list-block29 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Giving screens; reused for ministry page locations, 2026-12-05). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { MapPin, MoreHorizontal, Navigation, Pencil, Plus, Star, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormSection } from "@/components/form-section";
import { LocationDialog } from "@/components/ministry-page/location-dialog";
import { visibilityIcon } from "@/components/ministry-page/visibility-menu";
import { blankLocation, locationBody, ministryPageLimits, withoutLocation, withPrimary, type LocationDraft } from "@/lib/ministry-page";
import { ministryMapsLink } from "@/lib/ministry-profile";

/**
 * The ministry's places: one row per location (its name, city and service times, Primary, who sees it), Open in maps, Edit, Make primary and
 * Remove. The row opens the location (full screen on a phone). Changes join the page draft and are saved with the page.
 */
export function MinistryLocations({ locations, canPin, onChange }: { locations: LocationDraft[]; canPin: boolean; onChange: (locations: LocationDraft[]) => void }) {
  const t = useTranslations("MinistryPage.locations"), v = useTranslations("MinistryPage.visibility"), page = useTranslations("MinistryPage");
  const [editing, setEditing] = useState<LocationDraft | null>(null), [removing, setRemoving] = useState<LocationDraft | null>(null);
  const full = locations.length >= ministryPageLimits.locations;
  function done(location: LocationDraft) {
    const exists = locations.some((item) => item.key === location.key);
    const next = exists ? locations.map((item) => item.key === location.key ? location : item) : [...locations, location];
    onChange(location.primary ? withPrimary(next, location.key) : next);
    setEditing(null);
  }
  const add = <Button type="button" variant="outline" size="responsive" disabled={full} onClick={() => setEditing(blankLocation(locations.length === 0))} data-location-add=""><Plus aria-hidden="true" />{t("add")}</Button>;

  return <Card className="py-5 lg:py-6" data-ministry-section="locations"><CardContent className="px-4 lg:px-6">
    <FormSection title={page("sections.locations")} actions={add}>
      {locations.length === 0 ? <p className="text-sm text-muted-foreground">{t("empty")}</p> :
        <ItemGroup className="gap-0 has-data-[size=sm]:gap-0" aria-label={page("sections.locations")} data-location-list="">
          {locations.map((location) => {
            const Visible = visibilityIcon[location.visibility], body = locationBody(location);
            return <Item key={location.key} role="listitem" size="sm" variant="outline" className="relative flex-nowrap rounded-none border-x-0 border-t-0 px-0 last:border-b-0" data-location-row={location.name}>
              <ItemMedia className="bg-muted size-10 self-start rounded-xl border"><MapPin aria-hidden="true" className="size-4" /></ItemMedia>
              <ItemContent className="min-w-0 gap-1">
                <ItemTitle className="w-full">
                  <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-start outline-none after:absolute after:inset-0 focus-visible:underline lg:min-h-0" onClick={() => setEditing(location)}>
                    <span className="truncate">{location.name}</span>
                    {location.primary && <Badge variant="secondary" className="shrink-0">{t("primary")}</Badge>}
                  </button>
                </ItemTitle>
                <ItemDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span>{[location.city, location.country].filter(Boolean).join(", ")}</span>
                  <span>{t("serviceTimeCount", { count: location.serviceTimes.length })}</span>
                  <span className="inline-flex items-center gap-1"><Visible aria-hidden="true" className="size-3" />{v(location.visibility)}</span>
                </ItemDescription>
              </ItemContent>
              <ItemActions className="relative z-10">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="ghost" size="icon-sm" className="max-lg:size-11" aria-label={t("actionsFor", { name: location.name })}><MoreHorizontal /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem className="max-lg:min-h-11" onSelect={() => setEditing(location)}><Pencil />{t("edit")}</DropdownMenuItem>
                    {!location.primary && <DropdownMenuItem className="max-lg:min-h-11" onSelect={() => onChange(withPrimary(locations, location.key))}><Star />{t("makePrimary")}</DropdownMenuItem>}
                    <DropdownMenuItem asChild className="max-lg:min-h-11"><a href={ministryMapsLink(body)} target="_blank" rel="noopener noreferrer"><Navigation />{t("openInMaps")}</a></DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" className="max-lg:min-h-11" onSelect={() => setRemoving(location)}><Trash2 />{t("remove")}</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </ItemActions>
            </Item>;
          })}
        </ItemGroup>}
    </FormSection>
    {editing && <LocationDialog location={editing} canPin={canPin} onlyLocation={locations.length === 0 || (locations.length === 1 && locations[0].key === editing.key)} onClose={() => setEditing(null)} onDone={done} />}
    <ConfirmDialog open={removing !== null} onOpenChange={(open) => { if (!open) setRemoving(null); }} title={t("removeTitle")} description={t("removeDescription")}
      confirmLabel={t("remove")} cancelLabel={t("cancel")} onConfirm={() => { if (removing) onChange(withoutLocation(locations, removing.key)); setRemoving(null); }} />
  </CardContent></Card>;
}
