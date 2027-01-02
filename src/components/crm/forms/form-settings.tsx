"use client";
import { NewListRow } from "@/components/newsletter/new-list";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useCrmRequest } from "@/components/crm/request";
import { ImageSlot } from "@/components/image-slot";
import { SearchableSelect } from "@/components/searchable-select";
import { InviteDialog } from "@/components/settings/members/invite-dialog";
import { ChevronDown, Columns2, Moon, Rows3, Square, Sun, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { asksFor, CLICKS_COUNTED_LINE, setNameQuestion, signupWording } from "@/lib/newsletter-signup";
import type { ListChoice } from "@/components/newsletter/signup-forms-list";
import { ConsentWordingPanel } from "@/components/newsletter/consent-wording-panel";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { chipLook, chipLookOn } from "@/components/ui/chip-look";
import { cn } from "@/lib/utils";
import { backgroundClass, buttonClass, coverClass } from "@/components/forms/public-form";
import { backgroundIds, buttonColorIds, coverIds, formLimits, layouts, type FormDefinition, type FormLayout, type FormSettings } from "@/lib/crm-forms";
import { uploadCatalogFile, type StoredUploadOutcome } from "@/lib/stored-upload";

export type Destination = { value: string; label: string };
export type Member = { id: string; name: string };
type Update = (fn: (settings: FormSettings) => FormSettings, key?: string) => void;

function Section({ id, title, open, onOpen, children }: { id: string; title: string; open: boolean; onOpen: (open: boolean) => void; children: React.ReactNode }) {
  return <Collapsible open={open} onOpenChange={onOpen} className="rounded-xl border bg-card max-lg:shadow-soft" data-settings-section={id}>
    <CollapsibleTrigger className="flex min-h-12 w-full items-center justify-between gap-2 px-4 text-left text-sm font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      {title}<ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" /></CollapsibleTrigger>
    <CollapsibleContent><div className="space-y-4 px-4 pb-4">{children}</div></CollapsibleContent>
  </Collapsible>;
}
const Row = ({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) =>
  <div className="grid gap-2 sm:grid-cols-[minmax(0,8rem)_minmax(0,1fr)] sm:items-center"><Label htmlFor={htmlFor} className="text-sm font-normal text-muted-foreground">{label}</Label><div className="min-w-0">{children}</div></div>;
const Toggle = ({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (value: boolean) => void }) =>
  <Label htmlFor={id} className="flex min-h-11 items-center justify-between gap-3 font-normal">{label}<Switch id={id} checked={checked} onCheckedChange={onChange} className="max-lg:relative max-lg:after:absolute max-lg:after:-inset-x-1.5 max-lg:after:-inset-y-[13px]" /></Label>;
/** Two or three options in a row, one chosen (a radio group drawn as separate chips). */
function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; icon?: React.ReactNode }[]; onChange: (value: T) => void }) {
  return <div role="radiogroup" aria-label={label} className="grid w-full auto-cols-fr grid-flow-col gap-1.5">
    {options.map((option) => <button key={option.value} type="button" role="radio" aria-checked={value === option.value} onClick={() => onChange(option.value)}
      className={cn("inline-flex min-h-11 items-center justify-center gap-2 px-3 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", chipLook, value === option.value && chipLookOn)}>{option.icon}{option.label}</button>)}
  </div>;
}
const layoutIcon = { one: Rows3, two: Columns2, paged: Square } as const;

function FormMediaFields({ tenantId, mediaUrl, onRemember, form, onChange }: {
  tenantId: string;
  mediaUrl: (kind: "cover" | "logo", fileId?: string | null) => string | null;
  onRemember: (fileId: string) => void;
  form: FormDefinition;
  onChange: (fn: (form: FormDefinition) => FormDefinition, key?: string) => void;
}) {
  const tf = useTranslations("CrmForms"), t = useTranslations("CrmForms.settings.media"), uploads = useTranslations("Uploads.problems");
  const request = useCrmRequest();
  const held = useRef(new WeakMap<File, () => Promise<StoredUploadOutcome>>());
  const [removedCover, setRemovedCover] = useState<string | null>(null);
  const [removedLogo, setRemovedLogo] = useState<string | null>(null);
  const remember = (kind: "cover" | "logo", fileId: string) => {
    onRemember(fileId);
    onChange((f) => kind === "cover" ? { ...f, coverFileId: fileId } : { ...f, logoFileId: fileId });
  };

  async function upload(kind: "cover" | "logo", file: File, onProgress: (percent: number) => void): Promise<string | null> {
    const done = await (held.current.get(file)?.() ?? uploadCatalogFile(request, tenantId, file, { publicPicture: true, visibility: "private", onProgress }));
    if (done.ok) {
      held.current.delete(file);
      remember(kind, done.id);
      return null;
    }
    if (done.again) held.current.set(file, done.again);
    if (done.error) return done.error;
    if (done.problem === "scanning") return t("scanning");
    if (done.problem in { empty: 1, sourceTooLarge: 1, tooManyPixels: 1, outputTooLarge: 1, type: 1, heic: 1, unreadable: 1, moving: 1 }) {
      return uploads(done.problem as Parameters<typeof uploads>[0], { mb: 5 });
    }
    return tf("errors.saveFailed");
  }
  const coverPreview = mediaUrl("cover", form.coverFileId);
  const logoPreview = mediaUrl("logo", form.logoFileId) ?? (form.logoUrl && /^https:\/\//.test(form.logoUrl) ? form.logoUrl : null);

  return <div className="space-y-4" data-form-media="">
    <div className="space-y-2">
      <p className="text-sm font-medium">{t("cover")}</p>
      <ImageSlot shape="cover" ratio={2} pill label={t("cover").toLowerCase()} tenantId={tenantId} url={coverPreview} bytes={coverPreview ?? undefined}
        onFile={(file, onProgress) => upload("cover", file, onProgress)}
        onLibrary={async (fileId) => { remember("cover", fileId); return null; }}
        onRemove={form.coverFileId ? async () => { const removed = form.coverFileId!; setRemovedCover(removed); onChange((f) => ({ ...f, coverFileId: null })); return null; } : undefined}
        onUndo={removedCover ? async () => { const restore = removedCover; setRemovedCover(null); onChange((f) => ({ ...f, coverFileId: restore })); return null; } : undefined}
        removeLabel={t("removeCover")}>
        {form.cover !== "none" && <div className={cn("absolute inset-0", coverClass[form.cover])} aria-hidden="true" />}
      </ImageSlot>
      <div role="radiogroup" aria-label={t("presets")} className="grid grid-cols-3 gap-2">
        {coverIds.map((id) => <button key={id} type="button" role="radio" aria-checked={form.cover === id} aria-label={tf(`cover.options.${id}`)} onClick={() => onChange((f) => ({ ...f, cover: id }))}
          className={cn("h-11 rounded-md border outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", coverClass[id] || "bg-card", form.cover === id && "ring-2 ring-primary")}>{id === "none" && <X className="mx-auto size-4 text-muted-foreground" aria-hidden="true" />}</button>)}
      </div>
    </div>
    <div className="space-y-2">
      <p className="text-sm font-medium">{t("logo")}</p>
      <div className="flex flex-wrap items-start gap-4">
        <ImageSlot shape="circle" label={t("logo").toLowerCase()} tenantId={tenantId} url={logoPreview} bytes={mediaUrl("logo", form.logoFileId) ?? undefined}
          onFile={(file, onProgress) => upload("logo", file, onProgress)}
          onLibrary={async (fileId) => { remember("logo", fileId); return null; }}
          onRemove={form.logoFileId ? async () => { const removed = form.logoFileId!; setRemovedLogo(removed); onChange((f) => ({ ...f, logoFileId: null })); return null; } : undefined}
          onUndo={removedLogo ? async () => { const restore = removedLogo; setRemovedLogo(null); onChange((f) => ({ ...f, logoFileId: restore })); return null; } : undefined}
          removeLabel={t("removeLogo")} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Label htmlFor="form-logo" className="text-sm font-normal text-muted-foreground">{tf("logo.url")}</Label>
          <Input id="form-logo" className="min-h-11" inputMode="url" placeholder={tf("logo.placeholder")} value={form.logoUrl} maxLength={formLimits.url} onChange={(e) => onChange((f) => ({ ...f, logoUrl: e.target.value.trim() }), "logo")} />
          {form.logoUrl && !/^https:\/\//.test(form.logoUrl) && <p role="alert" className="text-sm text-destructive">{tf("logo.invalid")}</p>}
        </div>
      </div>
    </div>
  </div>;
}

/** The Settings sidebar: collapsible sections for what happens after submitting, submission options, layout, colours and the default view. */
export function FormSettingsPanel({ form, destinations, members, invite, onSettings, onDestination, newsletter, endPage, media }: {
  form: FormDefinition; destinations: Destination[]; members: Member[];
  /** Set for someone who may invite staff. */ invite?: { tenantId: string; owner: boolean } | null; onSettings: Update; onDestination: (value: string) => void;
  /** Phones: the end screen is edited here; desktop keeps it on Build. */
  endPage?: { title: string; fields: React.ReactNode };
  /** Cover and logo picture controls (private ministry files until published). */
  media?: {
    tenantId: string;
    mediaUrl: (kind: "cover" | "logo", fileId?: string | null) => string | null;
    onRemember: (fileId: string) => void;
    onChange: (fn: (form: FormDefinition) => FormDefinition, key?: string) => void;
  };
  /** A newsletter sign-up form: its lists, wording and name questions replace the CRM destination, owner, labels and hidden-field settings. */
  newsletter?: { tenantId: string; lists: ListChoice[]; onChange: (fn: (form: FormDefinition) => FormDefinition, key?: string) => void };
}) {
  const t = useTranslations("CrmForms.settings"), s = form.settings;
  const [inviting, setInviting] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({ media: true, after: true, submission: true, layout: true, colors: true, view: true, end: true, lists: true, names: true, consent: true });
  const tn = useTranslations("CrmForms.newsletter");
  const [label, setLabel] = useState("");
  const set = (id: string) => (value: boolean) => setOpen((current) => ({ ...current, [id]: value }));
  const addLabel = () => { const value = label.trim(); if (!value || s.labels.includes(value) || s.labels.length >= formLimits.labels) return; onSettings((x) => ({ ...x, labels: [...x.labels, value] })); setLabel(""); };
  const urlInvalid = s.redirectUrl !== "" && !/^https:\/\/\S+$/.test(s.redirectUrl);
  const destValue = form.destination ? (form.destination.type === "pipeline" ? `pipeline:${form.destination.pipelineId}` : form.destination.type) : "";
  const config = form.newsletter, tenantId = newsletter?.tenantId ?? "";
  const toggleList = (id: string, on: boolean) => newsletter?.onChange((f) => f.newsletter ? { ...f, newsletter: { ...f.newsletter, listIds: on ? [...f.newsletter.listIds, id] : f.newsletter.listIds.filter((x) => x !== id) } } : f);
  return <div className="space-y-3" data-form-settings>
    {media && <Section id="media" title={t("media.title")} open={open.media} onOpen={set("media")}>
      <FormMediaFields tenantId={media.tenantId} mediaUrl={media.mediaUrl} onRemember={media.onRemember} form={form} onChange={media.onChange} />
    </Section>}
    {newsletter && config && <>
      <Section id="lists" title={tn("lists")} open={open.lists} onOpen={set("lists")}>
        <NewListRow tenantId={tenantId} onCreated={(id) => toggleList(id, true)} />
        {newsletter.lists.length > 0 && <fieldset className="space-y-1" data-signup-lists><legend className="sr-only">{tn("lists")}</legend>
            {newsletter.lists.map((list) => <Label key={list.id} htmlFor={`signup-list-${list.id}`} className="flex min-h-11 items-center gap-3 font-normal">
              <Checkbox id={`signup-list-${list.id}`} checked={config.listIds.includes(list.id)} onCheckedChange={(value) => toggleList(list.id, value === true)} />
              <span className="min-w-0 truncate">{list.name}</span><span className="ms-auto truncate text-xs text-muted-foreground">{list.audience}</span></Label>)}</fieldset>}
        {config.listIds.length === 0 && <p role="alert" className="text-sm text-destructive">{tn("pickOne")}</p>}
      </Section>
      <Section id="names" title={tn("names")} open={open.names} onOpen={set("names")}>
        <Toggle id="set-first" label={tn("first")} checked={asksFor(form, "first")} onChange={(on) => newsletter.onChange((f) => setNameQuestion(f, "first", on, tn("firstLabel")))} />
        <Toggle id="set-last" label={tn("last")} checked={asksFor(form, "last")} onChange={(on) => newsletter.onChange((f) => setNameQuestion(f, "last", on, tn("lastLabel")))} />
      </Section>
      <Section id="consent" title={tn("consent")} open={open.consent} onOpen={set("consent")}>
        <ConsentWordingPanel wordingVersion={config.wordingVersion} heading={tn("wordingShown")} lines={[config.consentText, config.fixedNotice]}
          footnote={tn("countedWording", { version: signupWording(config.wordingVersion, true), line: CLICKS_COUNTED_LINE })} />
      </Section></>}
    {!newsletter && <Section id="after" title={t("after.title")} open={open.after} onOpen={set("after")}>
      <Row label={t("after.saveTo")} htmlFor="set-destination">
        <NativeSelect id="set-destination" className="w-full max-lg:min-h-11" value={destValue} onChange={(e) => onDestination(e.target.value)}>
          <NativeSelectOption value="">{t("after.notSet")}</NativeSelectOption>{destinations.map((d) => <NativeSelectOption key={d.value} value={d.value}>{d.label.replace(/^Pipeline:\s*/i, "")}</NativeSelectOption>)}</NativeSelect></Row>
      <Row label={t("after.owner")} htmlFor="set-owner">
        <div className="min-w-0 space-y-1">
          <SearchableSelect id="set-owner" ariaLabel={t("after.owner")} className="w-full" value={s.ownerId ?? undefined} onChange={(value) => onSettings((x) => ({ ...x, ownerId: value ?? null }))}
            options={members.map((m) => ({ value: m.id, label: m.name }))} allLabel={t("after.noOwner")} placeholder={t("after.noOwner")} searchLabel={t("after.searchOwner")} emptyLabel={t("after.noOwnerMatch")}
            createNew={invite ? { label: t("after.invite"), onSelect: () => setInviting(true) } : undefined} />
          <p className="text-xs text-muted-foreground">{t(invite ? "after.inviteHint" : "after.staffOnly")}</p>
          {invite && <InviteDialog tenantId={invite.tenantId} open={inviting} owner={invite.owner} onOpenChange={setInviting} onInvited={() => setInviting(false)} />}
        </div></Row>
      <Row label={t("after.labels")} htmlFor="set-label">
        <div className="space-y-2"><div className="flex gap-2"><Input id="set-label" className="min-h-11" value={label} maxLength={formLimits.labelLength} placeholder={t("after.labelPlaceholder")} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLabel(); } }} />
          <Button type="button" variant="outline" className="min-h-11" onClick={addLabel}>{t("after.addLabel")}</Button></div>
          {s.labels.length > 0 && <ul className="flex flex-wrap gap-2" aria-label={t("after.labels")}>{s.labels.map((l) => <li key={l}><Badge variant="secondary" className="gap-1 ps-2 pe-0">{l}
            <button type="button" aria-label={t("after.removeLabel", { label: l })} className="flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 -my-3" onClick={() => onSettings((x) => ({ ...x, labels: x.labels.filter((y) => y !== l) }))}><X className="size-3" aria-hidden="true" /></button></Badge></li>)}</ul>}</div></Row>
    </Section>}
    {endPage && <Section id="end" title={endPage.title} open={open.end} onOpen={set("end")}>{endPage.fields}</Section>}
    <Section id="submission" title={t("submission.title")} open={open.submission} onOpen={set("submission")}>
      <Row label={t("submission.redirect")} htmlFor="set-redirect">
        <Input id="set-redirect" className="min-h-11" inputMode="url" placeholder={t("submission.redirectPlaceholder")} value={s.redirectUrl} maxLength={formLimits.url} aria-invalid={urlInvalid || undefined}
          onChange={(e) => onSettings((x) => ({ ...x, redirectUrl: e.target.value.trim() }), "redirect")} />{urlInvalid && <p role="alert" className="mt-1 text-sm text-destructive">{t("submission.redirectInvalid")}</p>}</Row>
      <Row label={t("submission.button")} htmlFor="set-button"><Input id="set-button" className="min-h-11" value={s.buttonLabel} maxLength={formLimits.button} onChange={(e) => onSettings((x) => ({ ...x, buttonLabel: e.target.value }), "button")} /></Row>
      {!newsletter && <Toggle id="set-resubmit" label={t("submission.resubmit")} checked={s.showResubmit} onChange={(v) => onSettings((x) => ({ ...x, showResubmit: v }))} />}
      <Toggle id="set-spam" label={t("submission.spam")} checked={s.spamCheck} onChange={(v) => onSettings((x) => ({ ...x, spamCheck: v }))} />
      {!newsletter && <>
        <Toggle id="set-hidden-campaign" label={t("submission.hiddenCampaign")} checked={s.hiddenCampaign} onChange={(v) => onSettings((x) => ({ ...x, hiddenCampaign: v }))} />
        <Toggle id="set-hidden-source" label={t("submission.hiddenSource")} checked={s.hiddenSource} onChange={(v) => onSettings((x) => ({ ...x, hiddenSource: v }))} /></>}
    </Section>
    <Section id="layout" title={t("layout.title")} open={open.layout} onOpen={set("layout")}>
      <div role="radiogroup" aria-label={t("layout.title")} className="grid grid-cols-3 gap-2">
        {layouts.map((layout: FormLayout) => { const Icon = layoutIcon[layout]; return <button key={layout} type="button" role="radio" aria-checked={s.layout === layout} onClick={() => onSettings((x) => ({ ...x, layout }))}
          className={cn("flex min-h-20 flex-col items-center justify-center gap-2 rounded-lg border p-2 text-center text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", s.layout === layout ? "border-primary bg-accent" : "hover:bg-accent/50")}>
          <Icon className="size-5" aria-hidden="true" />{t(`layout.${layout}`)}</button>; })}</div>
      {s.layout === "paged" && <Row label={t("layout.startLabel")} htmlFor="set-start"><Input id="set-start" className="min-h-11" value={s.startLabel} maxLength={formLimits.button} onChange={(e) => onSettings((x) => ({ ...x, startLabel: e.target.value }), "start")} /></Row>}
    </Section>
    <Section id="colors" title={t("colors.title")} open={open.colors} onOpen={set("colors")}>
      {/* The form's own page follows the visitor's device and draws its background; only a sign-up's separate address still uses these two. */}
      {newsletter && <><Segmented label={t("colors.title")} value={s.theme} onChange={(theme) => onSettings((x) => ({ ...x, theme }))}
        options={[{ value: "light", label: t("colors.light"), icon: <Sun className="size-4" aria-hidden="true" /> }, { value: "dark", label: t("colors.dark"), icon: <Moon className="size-4" aria-hidden="true" /> }]} />
      <div role="radiogroup" aria-label={t("colors.background")} className="space-y-2"><p className="text-sm text-muted-foreground">{t("colors.background")}</p>
        <div className="flex flex-wrap gap-1">{backgroundIds.map((id) => <button key={id} type="button" role="radio" aria-checked={s.background === id} aria-label={t(`colors.backgrounds.${id}`)} onClick={() => onSettings((x) => ({ ...x, background: id }))}
          className="flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><span className={cn("size-8 rounded-full border", backgroundClass[id], s.background === id && "ring-2 ring-primary ring-offset-2 ring-offset-card")} /></button>)}</div></div></>}
      <div role="radiogroup" aria-label={t("colors.button")} className="space-y-2"><p className="text-sm text-muted-foreground">{t("colors.button")}</p>
        <div className="flex flex-wrap gap-1">{buttonColorIds.map((id) => <button key={id} type="button" role="radio" aria-checked={s.buttonColor === id} aria-label={t(`colors.buttons.${id}`)} onClick={() => onSettings((x) => ({ ...x, buttonColor: id }))}
          className="flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><span className={cn("size-8 rounded-full border", buttonClass[id].split(" ")[0], s.buttonColor === id && "ring-2 ring-primary ring-offset-2 ring-offset-card")} /></button>)}</div></div>
    </Section>
    <Section id="view" title={t("view.title")} open={open.view} onOpen={set("view")}>
      <Row label={t("view.landing")}><Segmented label={t("view.landing")} value={s.landing} onChange={(landing) => onSettings((x) => ({ ...x, landing }))}
        options={[{ value: "preview", label: t("view.preview") }, { value: "build", label: t("view.build") }]} /></Row>
    </Section>
  </div>;
}
