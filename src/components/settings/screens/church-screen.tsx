/** Harvest composition on the Settings reference's form group and switch row (FieldCard, st-item, shadcn Switch); no kit code of its own. */
"use client";
/* eslint-disable @next/next/no-img-element -- the cover is a short-lived signed redirect from the server; not optimisable */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Map as MapIcon, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { FilePicker } from "@/components/docs/file-picker";
import { ChurchPreview } from "@/components/settings/church-preview";
import { CardField, FieldCard } from "@/components/settings/field-card";
import { OrgTile } from "@/components/settings/org-tile";
import { SavedStatus } from "@/components/settings/saved-status";
import { ServiceRows } from "@/components/settings/service-rows";
import { SettingsList } from "@/components/settings/settings-list";
import { SocialLinkRows } from "@/components/settings/social-link-rows";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useMinistryPage } from "@/hooks/use-ministry-page";
import { useRequest } from "@/hooks/use-request";
import { useSettingsAutosave } from "@/hooks/use-settings-autosave";
import { addressLine, ministryPageLimits, pinState, type ImageField, type MinistryPageDraft, type TextField } from "@/lib/ministry-page";
import { denominations } from "@/lib/ministry-profile";

/** The short switch row under a field: "Show on profile", named for its part to assistive technology. */
function ShowRow({ part, checked, disabled, onChange }: { part: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  const t = useTranslations("SettingsScreens.church");
  return <label className="st-item st-switch-row border-t border-[var(--st-line)]">
    <span className="st-grow"><span className="st-title">{t("show")}</span></span>
    <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={t("showPart", { part })} className="after:absolute after:inset-0 after:content-['']" />
  </label>;
}

/**
 * Ministry details → Church profile: exactly what the public church profile shows, each part with its own "Show on profile" switch (the name is always shown
 * once published). Before publication a part filled for the first time starts shown, except the pastor, email and phone; after it, and for a choice already
 * stored, nothing changes by itself. The address and its map pin are the primary location's, typed once there. Saves by itself.
 */
export function ChurchProfileScreen({ ministry, onOpen }: { ministry: { tenantId: string; name: string; role: string }; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsScreens.church"), shared = useTranslations("SettingsScreens.ministry"), images = useTranslations("MinistryPage.images"), router = useRouter(), request = useRequest(), owner = ministry.role === "owner";
  const page = useMinistryPage(ministry.tenantId, owner, ministry.name);
  const [name, setName] = useState(ministry.name), [preview, setPreview] = useState(false), [picking, setPicking] = useState<ImageField | null>(null);
  const rename = useSettingsAutosave<string>(async (value) => {
    const response = await fetch(`/api/workspaces/${ministry.tenantId}/name`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: value }) });
    if (response.ok) { page.setText("name", { value }); router.refresh(); }
    return response.ok;
  });
  if (page.state.status === "loading") return <div className="max-w-xl space-y-4" aria-busy="true"><Skeleton className="h-16 w-full" /><Skeleton className="h-40 w-full" /></div>;
  if (page.state.status === "error") return <Alert variant="destructive" role="alert" className="max-w-xl"><AlertDescription>{shared("loadFailed")} <Button type="button" variant="link" onClick={page.reload}>{shared("retry")}</Button></AlertDescription></Alert>;
  const { draft, read, conflict, imageUrls } = page.state;
  const place = draft.locations.find((location) => location.primary) ?? draft.locations[0];
  /** Never chosen before, on a profile that is not published: the first value here starts shown. On a published one nothing becomes public by itself. */
  const fresh = (field: string) => !draft.published && !read.settings[field];
  const type = (field: "website" | "tradition", value: string, now = false) =>
    page.setText(field, { value, ...(fresh(field) && !draft.text[field].value.trim() && value.trim() ? { visibility: "public" as const } : {}) }, now);
  const visible = (field: TextField, on: boolean) => page.setText(field, { visibility: on ? "public" : "staff" }, true);
  const field = (key: "pastor" | "website" | "email" | "phone", options: { type?: string; max: number; readOnly?: boolean }) => <FieldCard>
    <CardField label={t(`labels.${key}`)}>{(id) => <Input id={id} type={options.type ?? "text"} dir={options.type ? "ltr" : undefined} value={draft.text[key].value} maxLength={options.max} readOnly={options.readOnly}
      onChange={(event) => key === "website" ? type(key, event.target.value) : page.setText(key, { value: event.target.value })} onBlur={page.flush} />}</CardField>
    <ShowRow part={t(`fields.${key}`)} checked={draft.text[key].visibility === "public"} disabled={options.readOnly || !draft.text[key].value.trim()} onChange={(on) => visible(key, on)} />
  </FieldCard>;
  const picture = (key: ImageField) => <FieldCard title={t(`pictures.${key}`)}>
    <div className="flex items-center gap-3 p-3" data-church-picture={key}>
      {key === "logo" ? <OrgTile image={imageUrls.logo} size={56} />
        : <span className="block h-14 w-28 shrink-0 overflow-hidden rounded-lg bg-[var(--st-tile)]">{imageUrls.cover && <img src={imageUrls.cover} alt="" className="size-full object-cover" />}</span>}
      <span className="min-w-0 flex-1" />
      <button type="button" className="st-textbtn" aria-label={t(`change.${key}`)} onClick={() => setPicking(key)}><ImagePlus aria-hidden="true" className="size-4" />{t("changeShort")}</button>
    </div>
    <ShowRow part={t(`fields.${key}`)} checked={draft.images[key].visibility === "public"} disabled={!draft.images[key].value} onChange={(on) => page.setImage(key, { visibility: on ? "public" : "staff" })} />
  </FieldCard>;
  async function pick(key: ImageField, file: { id: string }) {
    const result = await request<{ url: string }>(`/api/workspaces/${ministry.tenantId}/files/${file.id}/download`, { method: "GET" });
    page.setImage(key, { value: file.id, ...(fresh(key) ? { visibility: "public" as const } : {}) }, result.ok ? result.data.url : null);
  }
  const setPlace = (change: Partial<NonNullable<typeof place>>) => page.edit((d: MinistryPageDraft) => ({ ...d, locations: d.locations.map((location) => location.key === place?.key ? { ...location, ...change } : location) }));
  return <div className="mx-auto w-full max-w-xl" data-settings-screen="ministry/church">
    {conflict && <Alert variant="destructive" role="alert" className="mb-3"><AlertDescription>{shared("conflict")} <Button type="button" variant="link" onClick={page.reload}>{shared("reload")}</Button></AlertDescription></Alert>}
    {/* The church page shows nothing until the profile is published. */}
    <SettingsList groups={[{ id: "publish", rows: [{ id: "publish", kind: "switch", plain: true, icon: MapPin, label: t("publish"), detail: t("publishDetail"), checked: draft.published,
      onCheckedChange: (on) => page.edit((d: MinistryPageDraft) => ({ ...d, published: on, text: { ...d.text, name: { ...d.text.name, visibility: "public" } } }), true) }] }]} />
    {picture("cover")}
    {picture("logo")}
    <FieldCard title={t("identity")}>
      <CardField label={shared("name")}>{(id) => <Input id={id} value={name} maxLength={ministryPageLimits.name} required onChange={(event) => { setName(event.target.value); if (event.target.value.trim()) rename.schedule(event.target.value.trim()); }} onBlur={rename.flush} />}</CardField>
      <CardField label={shared("denomination")}>{(id) => <NativeSelect id={id} value={draft.text.tradition.value} onChange={(event) => type("tradition", event.target.value, true)}>
        <NativeSelectOption value="">{shared("denominationNone")}</NativeSelectOption>
        {denominations.map((value) => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}
      </NativeSelect>}</CardField>
      <ShowRow part={t("fields.tradition")} checked={draft.text.tradition.visibility === "public"} disabled={!draft.text.tradition.value} onChange={(on) => visible("tradition", on)} />
    </FieldCard>
    <FieldCard title={t("address")}>
      {place ? <>
        <button type="button" className="st-item" data-settings-row="address" onClick={() => onOpen(`ministry/locations/${place.key}`)}><span className="st-tile"><MapPin aria-hidden="true" className="size-[18px]" /></span>
          <span className="st-grow"><span className="st-title">{place.name || t("address")}</span><span className="st-detail">{addressLine(place)}</span></span></button>
        <button type="button" className="st-item border-t border-[var(--st-line)]" data-settings-row="pin" onClick={() => onOpen(`ministry/locations/${place.key}`)}><span className="st-tile"><MapIcon aria-hidden="true" className="size-[18px]" /></span>
          <span className="st-grow"><span className="st-title">{t("pin")}</span></span><span className="st-value">{t(`pinState.${pinState(place)}`)}</span></button>
        <ShowRow part={t("fields.place")} checked={place.visibility === "public"} onChange={(on) => { setPlace({ visibility: on ? "public" : "staff" }); page.flush(); }} />
      </> : <button type="button" className="st-item" data-settings-row="address" onClick={() => onOpen("ministry/locations")}><span className="st-tile"><MapPin aria-hidden="true" className="size-[18px]" /></span>
        <span className="st-grow"><span className="st-title">{t("addAddress")}</span></span></button>}
    </FieldCard>
    {place && <>
      {place.serviceTimes.some((line) => line.trim()) && <p className="st-note">{t("olderLines", { lines: place.serviceTimes.filter((line) => line.trim()).join(", ") })}</p>}
      {/* Before the profile is published nothing is public yet, so a first service starts its address and services shown. */}
      <ServiceRows key={place.key} rows={place.services} onChange={(services) => setPlace({ services, ...(!draft.published && place.services.length === 0 ? { visibility: "public" as const } : {}) })} onBlur={page.flush} />
    </>}
    {field("website", { type: "url", max: ministryPageLimits.website })}
    <SocialLinkRows items={draft.socialLinks.items} onBlur={page.flush}
      onChange={(items) => page.edit((d: MinistryPageDraft) => ({ ...d, socialLinks: { items, visibility: fresh("socialLinks") && d.socialLinks.items.length === 0 && items.length > 0 ? "public" : d.socialLinks.visibility } }))}
      footer={<ShowRow part={t("fields.social")} checked={draft.socialLinks.visibility === "public"} disabled={draft.socialLinks.items.length === 0}
        onChange={(on) => page.edit((d: MinistryPageDraft) => ({ ...d, socialLinks: { ...d.socialLinks, visibility: on ? "public" : "staff" } }), true)} />} />
    {field("pastor", { max: ministryPageLimits.pastor })}
    {field("email", { type: "email", max: ministryPageLimits.email, readOnly: !owner })}
    {field("phone", { type: "tel", max: ministryPageLimits.phone, readOnly: !owner })}
    <div className="st-stack"><button type="button" className="st-button" onClick={() => setPreview(true)}>{t("preview")}</button></div>
    <SavedStatus state={[rename.state, page.saving].includes("error") ? "error" : page.saving} />
    <FilePicker open={picking !== null} onOpenChange={(open) => { if (!open) setPicking(null); }} tenantId={ministry.tenantId} imagesOnly title={images(picking === "cover" ? "pick.cover" : "pick.logo")} onPick={(file) => { if (picking) void pick(picking, file); }} />
    <ChurchPreview open={preview} onOpenChange={setPreview} tenantId={ministry.tenantId} name={name} draft={draft} logo={imageUrls.logo} cover={imageUrls.cover} />
  </div>;
}
