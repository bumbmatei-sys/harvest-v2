/** Harvest composition on the Settings reference's form group and switch rows (FieldCard, SettingsList); no kit code of its own. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, ImagePlus, Map as MapIcon, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { ChurchPreview } from "@/components/settings/church-preview";
import { CardField, FieldCard } from "@/components/settings/field-card";
import { SavedStatus } from "@/components/settings/saved-status";
import { ServiceRows } from "@/components/settings/service-rows";
import { SettingsList, type SettingsListRow } from "@/components/settings/settings-list";
import { SocialLinkRows } from "@/components/settings/social-link-rows";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { useMinistryPage } from "@/hooks/use-ministry-page";
import { useSettingsAutosave } from "@/hooks/use-settings-autosave";
import { addressLine, ministryPageLimits, pinState, type MinistryPageDraft, type TextField } from "@/lib/ministry-page";
import { denominations } from "@/lib/ministry-profile";

/**
 * Ministry details → Church profile: exactly what the public church profile shows, each part with its own "Show on church profile" switch (the name is
 * always shown once the profile is published). The address and its map pin are the primary location's, typed once there. Saves by itself.
 */
export function ChurchProfileScreen({ ministry, onOpen }: { ministry: { tenantId: string; name: string; role: string }; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsScreens.church"), shared = useTranslations("SettingsScreens.ministry"), router = useRouter(), owner = ministry.role === "owner";
  const page = useMinistryPage(ministry.tenantId, owner, ministry.name);
  const [name, setName] = useState(ministry.name), [preview, setPreview] = useState(false);
  const rename = useSettingsAutosave<string>(async (value) => {
    const response = await fetch(`/api/workspaces/${ministry.tenantId}/name`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: value }) });
    if (response.ok) { page.setText("name", { value }); router.refresh(); }
    return response.ok;
  });
  if (page.state.status === "loading") return <div className="max-w-xl space-y-4" aria-busy="true"><Skeleton className="h-16 w-full" /><Skeleton className="h-40 w-full" /></div>;
  if (page.state.status === "error") return <Alert variant="destructive" role="alert" className="max-w-xl"><AlertDescription>{shared("loadFailed")} <Button type="button" variant="link" onClick={page.reload}>{shared("retry")}</Button></AlertDescription></Alert>;
  const { draft, conflict, imageUrls } = page.state;
  const place = draft.locations.find((location) => location.primary) ?? draft.locations[0];
  const show = (id: string, checked: boolean, onCheckedChange: (on: boolean) => void, label = t("show"), disabled = false): SettingsListRow => ({ id, kind: "switch", plain: true, icon: Eye, label, checked, disabled, onCheckedChange });
  const toggle = (rows: SettingsListRow[]) => <SettingsList groups={[{ id: rows[0].id, rows }]} />;
  const field = (key: TextField, options: { type?: string; max: number; readOnly?: boolean }) => <>
    <FieldCard><CardField label={t(`labels.${key as "pastor"}`)}>{(id) => <Input id={id} type={options.type ?? "text"} dir={options.type ? "ltr" : undefined} value={draft.text[key].value} maxLength={options.max} readOnly={options.readOnly}
      onChange={(event) => page.setText(key, { value: event.target.value })} onBlur={page.flush} />}</CardField></FieldCard>
    {toggle([show(`show-${key}`, draft.text[key].visibility === "public", (on) => page.setText(key, { visibility: on ? "public" : "staff" }, true), t("showPart", { part: t(`fields.${key}`) }), options.readOnly || !draft.text[key].value.trim())])}
  </>;
  const setPlace = (change: Partial<NonNullable<typeof place>>) => page.edit((d: MinistryPageDraft) => ({ ...d, locations: d.locations.map((location) => location.key === place?.key ? { ...location, ...change } : location) }));
  return <div className="mx-auto w-full max-w-xl" data-settings-screen="ministry/church">
    {conflict && <Alert variant="destructive" role="alert" className="mb-3"><AlertDescription>{shared("conflict")} <Button type="button" variant="link" onClick={page.reload}>{shared("reload")}</Button></AlertDescription></Alert>}
    <p className="st-intro">{t("intro")}</p>
    {/* The church page shows nothing until the profile is published; the name is then always shown. */}
    {toggle([show("publish", draft.published, (on) => page.edit((d: MinistryPageDraft) => ({ ...d, published: on, text: { ...d.text, name: { ...d.text.name, visibility: "public" } } }), true), t("publish"))])}
    <SettingsList groups={[{ id: "images", label: t("images"), rows: [{ id: "images", kind: "open", icon: ImagePlus, label: t("changeImages"), onSelect: () => onOpen("ministry/branding") }] }]} />
    {toggle([
      show("show-logo", draft.images.logo.visibility === "public", (on) => page.setImage("logo", { visibility: on ? "public" : "staff" }), t("showPart", { part: t("fields.logo") }), !draft.images.logo.value),
      show("show-cover", draft.images.cover.visibility === "public", (on) => page.setImage("cover", { visibility: on ? "public" : "staff" }), t("showPart", { part: t("fields.cover") }), !draft.images.cover.value),
    ])}
    <FieldCard title={t("identity")}>
      <CardField label={shared("name")}>{(id) => <Input id={id} value={name} maxLength={ministryPageLimits.name} required onChange={(event) => { setName(event.target.value); if (event.target.value.trim()) rename.schedule(event.target.value.trim()); }} onBlur={rename.flush} />}</CardField>
      <CardField label={shared("denomination")}>{(id) => <NativeSelect id={id} value={draft.text.tradition.value} onChange={(event) => page.setText("tradition", { value: event.target.value }, true)}>
        <NativeSelectOption value="">{shared("denominationNone")}</NativeSelectOption>
        {denominations.map((value) => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}
      </NativeSelect>}</CardField>
    </FieldCard>
    {draft.text.tradition.value && draft.text.tradition.visibility !== "public" && <p className="st-note">{t("denominationHidden")}</p>}
    {toggle([show("show-tradition", draft.text.tradition.visibility === "public", (on) => page.setText("tradition", { visibility: on ? "public" : "staff" }, true), t("showPart", { part: t("fields.tradition") }), !draft.text.tradition.value)])}
    <SettingsList groups={[{ id: "address", label: t("address"), rows: place ? [
      { id: "address", kind: "open", icon: MapPin, label: place.name || t("address"), detail: addressLine(place) || undefined, onSelect: () => onOpen(`ministry/locations/${place.key}`) },
      { id: "pin", kind: "open", icon: MapIcon, label: t("pin"), value: t(`pinState.${pinState(place)}`), onSelect: () => onOpen(`ministry/locations/${place.key}`) },
    ] : [{ id: "address", kind: "open", icon: MapPin, label: t("addAddress"), onSelect: () => onOpen("ministry/locations") }] }]} />
    {place && <>
      {place.serviceTimes.some((line) => line.trim()) && <p className="st-note">{t("olderLines", { lines: place.serviceTimes.filter((line) => line.trim()).join(", ") })}</p>}
      <ServiceRows key={place.key} rows={place.services} onChange={(services) => setPlace({ services })} onBlur={page.flush} />
      {toggle([show("show-place", place.visibility === "public", (on) => { setPlace({ visibility: on ? "public" : "staff" }); page.flush(); }, t("showPlace"))])}
    </>}
    {field("website", { type: "url", max: ministryPageLimits.website })}
    <SocialLinkRows items={draft.socialLinks.items} onChange={(items) => page.edit((d: MinistryPageDraft) => ({ ...d, socialLinks: { ...d.socialLinks, items } }))} onBlur={page.flush} />
    {toggle([show("show-social", draft.socialLinks.visibility === "public", (on) => page.edit((d: MinistryPageDraft) => ({ ...d, socialLinks: { ...d.socialLinks, visibility: on ? "public" : "staff" } }), true), t("showPart", { part: t("fields.social") }), draft.socialLinks.items.length === 0)])}
    {field("pastor", { max: ministryPageLimits.pastor })}
    {field("email", { type: "email", max: ministryPageLimits.email, readOnly: !owner })}
    {field("phone", { type: "tel", max: ministryPageLimits.phone, readOnly: !owner })}
    <div className="st-stack"><button type="button" className="st-button" onClick={() => setPreview(true)}><Eye aria-hidden="true" className="size-4" />{t("preview")}</button></div>
    <SavedStatus state={[rename.state, page.saving].includes("error") ? "error" : page.saving} />
    <ChurchPreview open={preview} onOpenChange={setPreview} tenantId={ministry.tenantId} name={name} draft={draft} logo={imageUrls.logo} cover={imageUrls.cover} />
  </div>;
}
