/** Harvest composition on the Settings reference's form group and switch row (FieldCard, st-item, shadcn Switch); no kit code of its own. */
"use client";
/* eslint-disable @next/next/no-img-element -- the cover is a short-lived signed redirect from the server; not optimisable */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Image as ImageIcon, ImagePlus, Map as MapIcon, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { FilePicker } from "@/components/docs/file-picker";
import { ChurchFacts } from "@/components/settings/church-facts";
import { ChurchListingSection } from "@/components/settings/church-listing-section";
import { ChurchPreview } from "@/components/settings/church-preview";
import { CardField, FieldCard } from "@/components/settings/field-card";
import { OrgTile } from "@/components/settings/org-tile";
import { PublishProfileRow } from "@/components/settings/publish-row";
import { SavedStatus } from "@/components/settings/saved-status";
import { ServiceRows } from "@/components/settings/service-rows";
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
function ShowRow({ part, label, checked, disabled, onChange }: { part?: string; /** Said instead of "Show on profile", where the row covers more than its card's title says. */ label?: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  const t = useTranslations("SettingsScreens.church");
  return <label className="st-item st-switch-row">
    <span className="st-grow"><span className="st-title">{label ?? t("show")}</span></span>
    <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={label ?? t("showPart", { part: part ?? "" })} className="after:absolute after:inset-0 after:content-['']" />
  </label>;
}

const Chevron = () => <span className="st-chev"><ChevronRight aria-hidden="true" className="size-[17px] rtl:rotate-180" /></span>;

/**
 * Ministry details → Church profile: exactly what the public church profile shows, each part with its own "Show on profile" switch (the name is always shown
 * once published). Before publication a picture, denomination, website or social link filled for the first time starts shown; the address and services, pastor,
 * email and phone never do, and after publication, or once a switch was touched or stored, nothing changes by itself. The address and its map pin are the primary location's, typed once there. Saves by itself.
 */
export function ChurchProfileScreen({ ministry, onOpen }: { ministry: { tenantId: string; name: string; role: string }; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsScreens.church"), shared = useTranslations("SettingsScreens.ministry"), images = useTranslations("MinistryPage.images"), router = useRouter(), request = useRequest(), owner = ministry.role === "owner";
  const page = useMinistryPage(ministry.tenantId, owner, ministry.name);
  const [name, setName] = useState(ministry.name), [preview, setPreview] = useState(false), [picking, setPicking] = useState<ImageField | null>(null);
  // The switches the person has set in this sitting: nothing turns them back.
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set()), touch = (field: string) => setTouched((all) => new Set(all).add(field));
  const rename = useSettingsAutosave<string>((value, _, signal) => page.rename(value, async (keepPublicName) => {
    const response = await fetch(`/api/workspaces/${ministry.tenantId}/name`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: value, keepPublicName }), keepalive: true, signal });
    if (!response.ok) return null;
    router.refresh();
    return response.json();
  }));
  if (page.state.status === "loading") return <div className="max-w-xl space-y-4" aria-busy="true"><Skeleton className="h-16 w-full" /><Skeleton className="h-40 w-full" /></div>;
  if (page.state.status === "error") return <Alert variant="destructive" role="alert" className="max-w-xl"><AlertDescription>{shared("loadFailed")} <Button type="button" variant="link" onClick={page.reload}>{shared("retry")}</Button></AlertDescription></Alert>;
  const { draft, read, conflict, imageUrls } = page.state;
  const place = draft.locations.find((location) => location.primary) ?? draft.locations[0];
  /** Never chosen before, on a profile that is not published: the first value here starts shown. On a published one nothing becomes public by itself. */
  const fresh = (field: string) => !draft.published && !read.settings[field] && !touched.has(field);
  const type = (field: "website" | "tradition", value: string, now = false) =>
    page.setText(field, { value, ...(fresh(field) && !draft.text[field].value.trim() && value.trim() ? { visibility: "public" as const } : {}) }, now);
  const visible = (field: TextField, on: boolean) => { touch(field); page.setText(field, { visibility: on ? "public" : "staff" }, true); };
  const field = (key: "pastor" | "website" | "email" | "phone", options: { type?: string; max: number; readOnly?: boolean }) => <FieldCard>
    <CardField label={t(`labels.${key}`)}>{(id) => <Input id={id} type={options.type ?? "text"} dir={options.type ? "ltr" : undefined} value={draft.text[key].value} maxLength={options.max} readOnly={options.readOnly}
      onChange={(event) => key === "website" ? type(key, event.target.value) : page.setText(key, { value: event.target.value })} onBlur={page.flush} />}</CardField>
    <ShowRow part={t(`fields.${key}`)} checked={draft.text[key].visibility === "public"} disabled={options.readOnly || !draft.text[key].value.trim()} onChange={(on) => visible(key, on)} />
  </FieldCard>;
  const picture = (key: ImageField) => {
    const set = Boolean(draft.images[key].value), shape = key === "logo" ? "size-14" : "h-14 w-28";
    return <FieldCard title={t(`pictures.${key}`)}>
      <div className="flex items-center gap-3 p-3" data-church-picture={key}>
        {!set ? <span className={`grid ${shape} shrink-0 place-items-center rounded-lg bg-[var(--st-tile)]`}><ImageIcon aria-hidden="true" className="size-5 text-[var(--st-muted)]" /></span>
          : key === "logo" ? <OrgTile image={imageUrls.logo} size={56} />
          : <span className="block h-14 w-28 shrink-0 overflow-hidden rounded-lg bg-[var(--st-tile)]">{imageUrls.cover && <img src={imageUrls.cover} alt="" className="size-full object-cover" />}</span>}
        <span className="min-w-0 flex-1" />
        <button type="button" className="st-textbtn" aria-label={set ? t(`change.${key}`) : undefined} onClick={() => setPicking(key)}><ImagePlus aria-hidden="true" className="size-4" />{set ? t("changeShort") : t(`addShort.${key}`)}</button>
      </div>
      {set && <ShowRow part={t(`fields.${key}`)} checked={draft.images[key].visibility === "public"} onChange={(on) => { touch(key); page.setImage(key, { visibility: on ? "public" : "staff" }); }} />}
    </FieldCard>;
  };
  async function pick(key: ImageField, file: { id: string }) {
    const result = await request<{ url: string }>(`/api/workspaces/${ministry.tenantId}/files/${file.id}/download`, { method: "GET" });
    page.setImage(key, { value: file.id, ...(fresh(key) ? { visibility: "public" as const } : {}) }, result.ok ? result.data.url : null);
  }
  const setPlace = (change: Partial<NonNullable<typeof place>>) => page.edit((d: MinistryPageDraft) => ({ ...d, locations: d.locations.map((location) => location.key === place?.key ? { ...location, ...change } : location) }));
  const showPlace = (on: boolean) => { setPlace({ visibility: on ? "public" : "staff" }); page.flush(); };
  return <div className="st-flush mx-auto w-full max-w-xl" data-settings-screen="ministry/church">
    {conflict && <Alert variant="destructive" role="alert" className="mb-3"><AlertDescription>{shared("conflict")} <Button type="button" variant="link" onClick={page.reload}>{shared("reload")}</Button></AlertDescription></Alert>}
    {/* The church page shows nothing until the profile is published. */}
    <PublishProfileRow published={draft.published} label={t("publish")} detail={t("publishDetail")}
      onChange={(on) => page.edit((d: MinistryPageDraft) => ({ ...d, published: on, text: { ...d.text, name: { ...d.text.name, visibility: "public" } } }), true)} />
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
    <ChurchFacts languages={draft.languages} accessibility={draft.accessibility}
      onLanguages={(languages) => page.edit((d: MinistryPageDraft) => ({ ...d, languages }), true)}
      onAccessibility={(accessibility) => page.edit((d: MinistryPageDraft) => ({ ...d, accessibility }), true)} />
    <FieldCard title={t("address")}>
      {place ? <>
        <button type="button" className="st-item" data-settings-row="address" onClick={() => onOpen(`ministry/locations/${place.key}`)}><span className="st-tile"><MapPin aria-hidden="true" className="size-[18px]" /></span>
          <span className="st-grow"><span className="st-title">{place.name || t("address")}</span><span className="st-detail">{addressLine(place)}</span></span><Chevron /></button>
        <button type="button" className="st-item" data-settings-row="pin" onClick={() => onOpen(`ministry/locations/${place.key}`)}><span className="st-tile"><MapIcon aria-hidden="true" className="size-[18px]" /></span>
          <span className="st-grow"><span className="st-title">{t("pin")}</span></span><span className="st-value">{t(`pinState.${pinState(place)}`)}</span><Chevron /></button>
        <ShowRow label={t("showPlace")} checked={place.visibility === "public"} onChange={showPlace} />
      </> : <button type="button" className="st-item" data-settings-row="address" onClick={() => onOpen("ministry/locations")}><span className="st-tile"><MapPin aria-hidden="true" className="size-[18px]" /></span>
        <span className="st-grow"><span className="st-title">{t("addAddress")}</span></span><Chevron /></button>}
    </FieldCard>
    {place && <>
      {place.serviceTimes.some((line) => line.trim()) && <p className="st-note">{t("olderLines", { lines: place.serviceTimes.filter((line) => line.trim()).join(", ") })}</p>}
      {/* A service never changes what is shown: the address it happens at stays as the person set it. */}
      <ServiceRows key={place.key} rows={place.services} onChange={(services) => setPlace({ services })} onBlur={page.flush} />
      {place.services.length > 0 && place.visibility !== "public" && <div className="st-stack">
        <p className="st-note !m-0">{t("placeHidden")}</p>
        <button type="button" className="st-button" onClick={() => showPlace(true)}>{t("showPlace")}</button>
      </div>}
    </>}
    {field("website", { type: "url", max: ministryPageLimits.website })}
    <SocialLinkRows items={draft.socialLinks.items} onBlur={page.flush}
      onChange={(items) => page.edit((d: MinistryPageDraft) => ({ ...d, socialLinks: { items, visibility: fresh("socialLinks") && d.socialLinks.items.length === 0 && items.length > 0 ? "public" : d.socialLinks.visibility } }))}
      footer={<ShowRow part={t("fields.social")} checked={draft.socialLinks.visibility === "public"} disabled={draft.socialLinks.items.length === 0}
        onChange={(on) => { touch("socialLinks"); page.edit((d: MinistryPageDraft) => ({ ...d, socialLinks: { ...d.socialLinks, visibility: on ? "public" : "staff" } }), true); }} />} />
    {field("pastor", { max: ministryPageLimits.pastor })}
    {field("email", { type: "email", max: ministryPageLimits.email, readOnly: !owner })}
    {field("phone", { type: "tel", max: ministryPageLimits.phone, readOnly: !owner })}
    <div className="st-stack"><button type="button" className="st-button" onClick={() => setPreview(true)}>{t("preview")}</button></div>
    <ChurchListingSection tenantId={ministry.tenantId} owner={owner} stamp={`${draft.published}:${page.saving === "saved"}`} />
    <SavedStatus state={[rename.state, page.saving].includes("error") ? "error" : page.saving} />
    <FilePicker open={picking !== null} onOpenChange={(open) => { if (!open) setPicking(null); }} tenantId={ministry.tenantId} imagesOnly title={images(picking === "cover" ? "pick.cover" : "pick.logo")} onPick={(file) => { if (picking) void pick(picking, file); }} />
    <ChurchPreview open={preview} onOpenChange={setPreview} tenantId={ministry.tenantId} name={name} draft={draft} logo={imageUrls.logo} cover={imageUrls.cover} />
  </div>;
}
