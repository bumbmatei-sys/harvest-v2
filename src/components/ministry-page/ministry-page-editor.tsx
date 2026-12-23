/** Derived from Shadcn UI Kit item form-layout14 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (reused for the ministry page, 2026-12-05). Visual reference only: the cover band with the overlapping logo; each image's control is a round button on the image (PhoneRoundButton, button-group15) opening the shared DropdownMenu; sections stack their title above the fields through the shared FormSection. Local changes: docs/ui-sources.md. */
/* eslint-disable @next/next/no-img-element -- the logo and cover are short-lived signed redirects from the server; not optimisable */
"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Camera, Ellipsis, Eye, ImagePlus, Landmark, Plus, Trash2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FilePicker } from "@/components/docs/file-picker";
import { FormSection } from "@/components/form-section";
import { StickySaveBar } from "@/components/sticky-save-bar";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { VisibilityMenu, VisibilityOptions } from "@/components/ministry-page/visibility-menu";
import { MinistryPagePreview } from "@/components/ministry-page/ministry-page-preview";
import { MinistryLocations } from "@/components/ministry-page/ministry-locations";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  draftKey, ministryPageLimits as limits, pageIssues, saveBody, toDraft,
  type ImageField, type MinistryPageDraft, type MinistryPageRead, type TextField, type Visibility,
} from "@/lib/ministry-page";

const imageUrl = (read: MinistryPageRead, field: ImageField) => typeof read.fields[field] === "string" ? `${read.fields[field]}?v=${read.version}` : null;

/**
 * Ministry > Ministry page (owners and admins): the page's public switch, identity with logo and cover, contact, links, service times and the
 * ministry's locations, each field with who sees it (Public, Members, Staff). One save writes the whole page with its version; a page changed
 * elsewhere is never overwritten (Reload). Only an owner may make a contact email or phone public (the server's rule).
 */
export function MinistryPageEditor({ tenantId, initial, owner, directory }: { tenantId: string; initial: MinistryPageRead; owner: boolean; directory?: React.ReactNode }) {
  const t = useTranslations("MinistryPage"), shell = useTranslations("ComponentsAppShell"), request = useRequest();
  const endpoint = `/api/workspaces/${tenantId}/profile`;
  const [read, setRead] = useState(initial);
  const [draft, setDraft] = useState(() => toDraft(initial));
  const [images, setImages] = useState(() => ({ logo: imageUrl(initial, "logo"), cover: imageUrl(initial, "cover") }));
  const [picking, setPicking] = useState<ImageField | null>(null), [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false), [touched, setTouched] = useState(false), [error, setError] = useState(""), [conflict, setConflict] = useState(false);
  const baseline = useMemo(() => JSON.stringify(saveBody(toDraft(read), read.version)), [read]);
  const dirty = JSON.stringify(saveBody(draft, read.version)) !== baseline;
  const issues = pageIssues(draft, read.version);
  const issue = (at: string) => touched ? issues.find((item) => item.at === at) : undefined;
  const setText = (field: TextField, patch: Partial<{ value: string; visibility: Visibility }>) => setDraft((d) => ({ ...d, text: { ...d.text, [field]: { ...d.text[field], ...patch } } }));
  const setImage = (field: ImageField, patch: Partial<{ value: string | null; visibility: Visibility }>) => setDraft((d) => ({ ...d, images: { ...d.images, [field]: { ...d.images[field], ...patch } } }));

  function reset(next: MinistryPageRead) {
    setRead(next); setDraft(toDraft(next)); setImages({ logo: imageUrl(next, "logo"), cover: imageUrl(next, "cover") });
    setTouched(false); setError(""); setConflict(false);
  }
  async function reload() {
    const result = await request<MinistryPageRead>(endpoint, { method: "GET" });
    if (!result.ok) { setError(result.error); return; }
    reset(result.data);
  }
  async function save() {
    setTouched(true); setError("");
    if (issues.length) return;
    setBusy(true);
    const result = await request<{ published: boolean; version: number }>(endpoint, { method: "PUT", body: saveBody(draft, read.version, owner ? undefined : toDraft(read)) });
    if (!result.ok) { setBusy(false); if (result.status === 409) setConflict(true); else setError(result.error); return; }
    const fresh = await request<MinistryPageRead>(endpoint, { method: "GET" });
    setBusy(false);
    if (fresh.ok) reset(fresh.data); else setError(fresh.error);
    notify.success(t("saved"));
  }
  async function pick(field: ImageField, file: { id: string }) {
    const result = await request<{ url: string }>(`/api/workspaces/${tenantId}/files/${file.id}/download`, { method: "GET" });
    setImage(field, { value: file.id });
    setImages((current) => ({ ...current, [field]: result.ok ? result.data.url : null }));
  }

  function textRow(field: TextField, options: { multiline?: boolean; type?: string; placeholder?: string } = {}) {
    const problem = issue(field), id = `ministry-${field}`, value = draft.text[field];
    const Control = options.multiline ? Textarea : Input;
    return <Field data-invalid={problem !== undefined} data-ministry-field={field}>
      <div className="flex items-center justify-between gap-2"><FieldLabel htmlFor={id}>{t(`fields.${field}`)}</FieldLabel>
        <VisibilityMenu field={t(`fields.${field}`)} value={value.visibility} onChange={(visibility) => setText(field, { visibility })} publicLocked={!owner && (field === "email" || field === "phone")} /></div>
      <Control id={id} className={cn(!options.multiline && "min-h-11 lg:min-h-9")} rows={options.multiline ? 4 : undefined} type={options.type} placeholder={options.placeholder}
        maxLength={limits[field]} value={value.value} aria-invalid={problem !== undefined} onChange={(event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText(field, { value: event.target.value })} />
      {problem && <FieldError>{t(`issues.${problem.kind}`)}</FieldError>}
    </Field>;
  }
  const section = (title: string, children: React.ReactNode, actions?: React.ReactNode, id?: string) =>
    <Card className="py-5 lg:py-6" data-ministry-section={id}><CardContent className="px-4 lg:px-6"><FormSection title={title} actions={actions}>{children}</FormSection></CardContent></Card>;
  // Each image's one control: a round button on the image (cover top-right, logo bottom-right) opening Add or Change, Remove and who sees it.
  const imageMenu = (field: ImageField, className: string) => {
    const set = Boolean(draft.images[field].value), Icon = field === "logo" ? Camera : ImagePlus;
    return <DropdownMenu>
      <DropdownMenuTrigger asChild><PhoneRoundButton label={t(`images.options.${field}`)} className={cn("absolute", className)} data-ministry-image-menu={field}><Icon aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => setPicking(field)}><ImagePlus aria-hidden="true" />{t(set ? `images.change.${field}` : `images.add.${field}`)}</DropdownMenuItem>
        {set && <DropdownMenuItem className="min-h-11 lg:min-h-8" variant="destructive" onSelect={() => { setImage(field, { value: null }); setImages((c) => ({ ...c, [field]: null })); }}><Trash2 aria-hidden="true" />{t(`images.remove.${field}`)}</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t("images.visibleTo")}</DropdownMenuLabel>
        <VisibilityOptions value={draft.images[field].visibility} onChange={(visibility) => setImage(field, { visibility })} />
      </DropdownMenuContent>
    </DropdownMenu>;
  };
  const logo = images.logo, cover = images.cover;

  return <div className="min-w-0 space-y-4 pb-4 lg:space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
      <div className="min-w-0"><div className="mb-1.5 flex items-center gap-2 text-xs text-muted-foreground max-lg:hidden"><Landmark className="size-3.5" aria-hidden="true" />{shell("workspace")}</div>
        <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1></div>
      <Button type="button" variant="outline" className="max-lg:hidden" onClick={() => setPreview(true)} data-ministry-preview-open=""><Eye aria-hidden="true" />{t("preview.open")}</Button>
    </div>

    {conflict && <Alert variant="destructive" role="alert" data-ministry-conflict=""><AlertDescription className="flex flex-wrap items-center gap-3">{t("conflict")}
      <Button type="button" variant="outline" size="responsive" onClick={() => void reload()}>{t("reload")}</Button></AlertDescription></Alert>}
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}

    {/* Page: published on or off (the switch-card1 row of ListInDiscover). On a phone the row ends with the round Preview and More buttons (the top
        bar keeps its section pills); More holds Published and Discard. */}
    <Card className="py-3 lg:py-4" data-ministry-section="page"><CardContent className="flex items-center gap-3 px-4 max-[359px]:gap-2 max-[359px]:px-3 lg:px-6">
      <label htmlFor="ministry-published" className="min-w-0 flex-1 text-base font-medium">{t("published.label")}</label>
      {/* A 44px tap area on a phone (an invisible extension around the switch). */}
      <Switch id="ministry-published" className="relative shrink-0 max-lg:after:absolute max-lg:after:-inset-[13px]" checked={draft.published} onCheckedChange={(published) => setDraft((d) => ({ ...d, published }))} />
      <div className="ms-2 flex shrink-0 items-center gap-2 max-[359px]:ms-0 lg:hidden" data-ministry-phone-actions="">
        <PhoneRoundButton label={t("preview.open")} onClick={() => setPreview(true)}><Eye aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
        <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("more")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuCheckboxItem className="min-h-11" checked={draft.published} onCheckedChange={(published) => setDraft((d) => ({ ...d, published: !!published }))}>{t("published.label")}</DropdownMenuCheckboxItem>
            <DropdownMenuItem className="min-h-11" disabled={!dirty} onSelect={() => reset(read)}>{t("discard")}</DropdownMenuItem>
          </DropdownMenuContent></DropdownMenu>
      </div>
    </CardContent></Card>

    {directory}

    {section(t("sections.identity"), <>
      <div data-ministry-images="">
        <div className="relative h-32 overflow-hidden rounded-lg border bg-muted lg:h-40" data-ministry-cover={cover ? "image" : "empty"}>
          {cover && <img src={cover} alt={t("images.coverAlt")} className="size-full object-cover" onError={() => setImages((c) => ({ ...c, cover: null }))} />}
          {imageMenu("cover", "end-1.5 top-1.5")}
        </div>
        <div className="relative -mt-10 ms-4 size-20">
          <span className="flex size-20 items-center justify-center overflow-hidden rounded-full bg-muted ring-4 ring-card" data-ministry-logo={logo ? "image" : "empty"}>
            {logo ? <img src={logo} alt={t("images.logoAlt")} className="size-full object-cover" onError={() => setImages((c) => ({ ...c, logo: null }))} /> : <Landmark aria-hidden="true" className="size-7 text-muted-foreground" />}
          </span>
          {imageMenu("logo", "-bottom-2 -end-3")}
        </div>
      </div>
      {textRow("name")}
      {textRow("tradition")}
      {textRow("description", { multiline: true })}
    </>, undefined, "identity")}

    {section(t("sections.contact"), <>
      {textRow("website", { type: "url", placeholder: t("urlPlaceholder") })}
      {textRow("email", { type: "email" })}
      {textRow("phone", { type: "tel" })}
    </>, undefined, "contact")}

    {section(t("sections.links"), <ListRows draft={draft} setDraft={setDraft} issue={issue} kind="socialLinks" />,
      <VisibilityMenu field={t("sections.links")} value={draft.socialLinks.visibility} onChange={(visibility) => setDraft((d) => ({ ...d, socialLinks: { ...d.socialLinks, visibility } }))} />, "links")}

    {section(t("sections.serviceTimes"), <ListRows draft={draft} setDraft={setDraft} issue={issue} kind="serviceTimes" />,
      <VisibilityMenu field={t("sections.serviceTimes")} value={draft.serviceTimes.visibility} onChange={(visibility) => setDraft((d) => ({ ...d, serviceTimes: { ...d.serviceTimes, visibility } }))} />, "serviceTimes")}

    <MinistryLocations locations={draft.locations} canPin={owner} onChange={(locations) => setDraft((d) => ({ ...d, locations }))} />

    <StickySaveBar dirty={dirty} busy={busy} onSave={() => void save()} onDiscard={() => reset(read)} />
    <FilePicker open={picking !== null} onOpenChange={(open) => { if (!open) setPicking(null); }} tenantId={tenantId} imagesOnly
      title={t(picking === "cover" ? "images.pick.cover" : "images.pick.logo")} onPick={(file) => { if (picking) void pick(picking, file); }} />
    <MinistryPagePreview open={preview} onOpenChange={setPreview} draft={draft} logo={logo} cover={cover} />
  </div>;
}

/** Links (label and address) or service times, as list-block26 rows: one row per item with its remove button, and Add under the list. */
function ListRows({ draft, setDraft, issue, kind }: { draft: MinistryPageDraft; setDraft: React.Dispatch<React.SetStateAction<MinistryPageDraft>>; issue: (at: string) => unknown; kind: "socialLinks" | "serviceTimes" }) {
  const t = useTranslations(`MinistryPage.${kind}`), page = useTranslations("MinistryPage");
  const max = kind === "socialLinks" ? limits.socialLinks : limits.serviceTimes, count = draft[kind].items.length;
  const remove = (key: string) => setDraft((d) => kind === "socialLinks" ? { ...d, socialLinks: { ...d.socialLinks, items: d.socialLinks.items.filter((item) => item.key !== key) } }
    : { ...d, serviceTimes: { ...d.serviceTimes, items: d.serviceTimes.items.filter((item) => item.key !== key) } });
  const add = () => setDraft((d) => kind === "socialLinks" ? { ...d, socialLinks: { ...d.socialLinks, items: [...d.socialLinks.items, { key: draftKey(), label: "", url: "" }] } }
    : { ...d, serviceTimes: { ...d.serviceTimes, items: [...d.serviceTimes.items, { key: draftKey(), value: "" }] } });
  const invalid = (at: string) => issue(at) !== undefined;
  const rows = kind === "socialLinks"
    ? draft.socialLinks.items.map((link, index) => <li key={link.key} className="flex items-start gap-2 border-b py-2 last:border-b-0" data-ministry-row="">
      <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Input aria-label={t("labelFor", { number: index + 1 })} placeholder={t("label")} className="min-h-11 lg:min-h-9" maxLength={limits.linkLabel} value={link.label} aria-invalid={invalid(`socialLinks.${index}.label`)}
          onChange={(event) => setDraft((d) => ({ ...d, socialLinks: { ...d.socialLinks, items: d.socialLinks.items.map((item) => item.key === link.key ? { ...item, label: event.target.value } : item) } }))} />
        <Input aria-label={t("urlFor", { number: index + 1 })} placeholder={page("urlPlaceholder")} type="url" inputMode="url" className="min-h-11 lg:min-h-9" maxLength={limits.website} value={link.url} aria-invalid={invalid(`socialLinks.${index}.url`)}
          onChange={(event) => setDraft((d) => ({ ...d, socialLinks: { ...d.socialLinks, items: d.socialLinks.items.map((item) => item.key === link.key ? { ...item, url: event.target.value } : item) } }))} />
        {(invalid(`socialLinks.${index}.label`) || invalid(`socialLinks.${index}.url`)) && <p role="alert" className="text-sm text-destructive sm:col-span-2">{page("issues.link")}</p>}
      </div>
      <Button type="button" variant="ghost" size="icon" className="shrink-0 max-lg:size-11" aria-label={t("remove", { number: index + 1 })} onClick={() => remove(link.key)}><Trash2 aria-hidden="true" /></Button>
    </li>)
    : draft.serviceTimes.items.map((time, index) => <li key={time.key} className="flex items-center gap-2 border-b py-2 last:border-b-0" data-ministry-row="">
      <Input aria-label={t("item", { number: index + 1 })} placeholder={t("placeholder")} className="min-h-11 lg:min-h-9" maxLength={limits.serviceTime} value={time.value} aria-invalid={invalid(`serviceTimes.${index}`)}
        onChange={(event) => setDraft((d) => ({ ...d, serviceTimes: { ...d.serviceTimes, items: d.serviceTimes.items.map((item) => item.key === time.key ? { ...item, value: event.target.value } : item) } }))} />
      <Button type="button" variant="ghost" size="icon" className="shrink-0 max-lg:size-11" aria-label={t("remove", { number: index + 1 })} onClick={() => remove(time.key)}><Trash2 aria-hidden="true" /></Button>
    </li>);
  return <div className="space-y-2" data-ministry-list={kind}>
    {count > 0 ? <ul>{rows}</ul> : <p className="text-sm text-muted-foreground">{t("empty")}</p>}
    <Button type="button" variant="outline" size="responsive" disabled={count >= max} onClick={add}><Plus aria-hidden="true" />{t("add")}</Button>
  </div>;
}
