/** Derived from Shadcn UI Kit item form-layout14 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Link in bio rework). Visual reference only; local changes: docs/ui-sources.md. */
"use client";
import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldContent, FieldError, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { FormSection } from "@/components/form-section";
import { EventCoverPicker, type CoverChange } from "@/components/events/event-cover-picker";
import { NetworkMark } from "@/components/link-in-bio/bio-icons";
import { bioIconStyles, bioLimits, bioNetworks, bioPhotoAligns, type BioDefinition } from "@/lib/link-in-bio";
import { tapArea } from "@/lib/tap-area";
import { withHttps } from "@/lib/link-paste";
import { cn } from "@/lib/utils";
import { useCrmRequest } from "@/components/crm/request";
import { pictureMissing, type BioSettingsIdentity } from "@/lib/link-in-bio-settings";

/** A label-left row (stacked on a phone): the name of the setting, then its control. */
function ProfileRow({ title, htmlFor, children }: { title: string; htmlFor?: string; children: ReactNode }) {
  return <div className="grid gap-3 py-5 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-8">
    <FieldContent>{htmlFor ? <FieldLabel htmlFor={htmlFor}>{title}</FieldLabel> : <FieldTitle>{title}</FieldTitle>}</FieldContent>
    <div className="flex min-w-0 flex-col gap-3">{children}</div>
  </div>;
}

/** Back to following Settings after "Use another". */
function UseProfile({ onClick, busy }: { onClick: () => void; busy?: boolean }) {
  const t = useTranslations("LinkInBio.profile");
  return <Button type="button" variant="outline" className="min-h-11 self-start" disabled={busy} onClick={onClick} data-bio-use-profile>{t("useProfile")}</Button>;
}

/** "From your ministry profile": what the page follows, with the way to replace it for this page. */
function FromProfile({ children, onUseAnother, stacked = false, picture = false }: { children: ReactNode; onUseAnother: () => void; stacked?: boolean; picture?: boolean }) {
  const t = useTranslations("LinkInBio.profile");
  // The row wraps where it is narrow. Text (stacked) takes the whole line; a picture keeps its own size, so neither is squeezed.
  return <div className={cn("flex flex-wrap items-center", stacked ? "gap-x-2 gap-y-1" : "gap-3")} data-bio-from-profile>
    <div className={cn("min-w-0 break-words", stacked && "sm:basis-full", picture && "shrink-0")}>{children}</div>
    <span className="shrink-0 text-sm text-muted-foreground">{t("fromProfile")}</span>
    <Button type="button" variant="outline" className={cn("min-h-11 shrink-0", !stacked && "sm:ms-auto")} onClick={onUseAnother}>{t("useAnother")}</Button>
  </div>;
}

type Picture = { fileId: string | null; url: string | null; failed: () => void; onChange: (change: CoverChange) => void };

/**
 * The Profile step of the link in bio editor: cover on or off with a small square upload, the required profile photo and its position, name and the
 * one-line short bio, then the social and website icons in one style for the whole page. Uploads take effect at once (their own requests); text is saved with the draft.
 */
export function BioProfileStep({ pictures = true, definition, setDefinition, endpoint, version, cover, photo, onBusyChange, touched, issues, settings }: {
  /** Off in the phone builder, where the cover and photo are changed on the page itself. */ pictures?: boolean; definition: BioDefinition; setDefinition: (patch: Partial<BioDefinition>) => void; endpoint: string; version: number; cover: Picture; photo: Picture;
  onBusyChange: (busy: boolean) => void; touched: boolean; issues: Record<string, string>; settings: BioSettingsIdentity;
}) {
  const t = useTranslations("LinkInBio");
  const [own, setOwn] = useState({ name: false, photo: false, cover: false, bio: false, socials: false });
  const request = useCrmRequest(), [clearing, setClearing] = useState(false), [clearFailed, setClearFailed] = useState("");
  const followsBio = !own.bio && definition.bio === "" && settings.bio !== null;
  const followsSocials = !own.socials && definition.socials.length === 0 && settings.socials.length > 0;
  // A picture uploaded for this page is taken off it, so the page follows Settings again.
  async function takeProfilePicture(key: "photo" | "cover", picture: Picture) {
    if (picture.fileId) {
      setClearing(true); setClearFailed("");
      const result = await request<CoverChange>(`${endpoint}/${key === "cover" ? "banner" : "photo"}/cover`, { method: "PUT", body: { fileId: null, version } });
      setClearing(false);
      if (!result.ok) { setClearFailed(result.error); return; }
      picture.onChange(result.data);
    }
    setOwn((previous) => ({ ...previous, [key]: false }));
  }
  const followsName = !own.name && settings.name !== null && definition.name === "";
  const followsPhoto = !own.photo && !photo.fileId && settings.logo !== null, followsCover = !own.cover && !cover.fileId && settings.cover !== null;
  const nameMissing = touched && !definition.name.trim() && settings.name === null, photoMissing = touched && pictureMissing(photo.fileId, settings);
  const taken = definition.socials.map((s) => s.network);
  const updateSocial = (index: number, patch: Partial<BioDefinition["socials"][number]>) => setDefinition({ socials: definition.socials.map((s, i) => i === index ? { ...s, ...patch } : s) });
  return <>
    <FormSection title={<span className="sr-only">{t("steps.profile")}</span>}>
      <div className="divide-y" data-bio-profile>
        {pictures && <>
        <ProfileRow title={t("profile.cover")}>
          <Label htmlFor="bio-cover-on" className="flex min-h-11 items-center gap-3 font-normal"><Switch id="bio-cover-on" className={tapArea.switch} checked={definition.cover} onCheckedChange={(on) => setDefinition({ cover: on })} />{t("profile.coverShow")}</Label>
          {definition.cover && followsCover && <FromProfile picture onUseAnother={() => setOwn({ ...own, cover: true })}>
            {/* eslint-disable-next-line @next/next/no-img-element -- the ministry's own private picture, served by its access-checked address */}
            <img src={settings.cover!} alt="" className="size-16 rounded-md border object-cover" /></FromProfile>}
          {definition.cover && !followsCover && <EventCoverPicker variant="square" namespace="LinkInBio.banner" endpoint={`${endpoint}/banner`} saved coverFileId={cover.fileId} version={version} url={cover.url} onUrlFailed={cover.failed} onChange={cover.onChange} onBusyChange={onBusyChange} />}
          {definition.cover && !followsCover && settings.cover !== null && <UseProfile busy={clearing} onClick={() => void takeProfilePicture("cover", cover)} />}
        </ProfileRow>
        <ProfileRow title={t("profile.photoRow")}>
          {followsPhoto ? <FromProfile picture onUseAnother={() => setOwn({ ...own, photo: true })}>
            {/* eslint-disable-next-line @next/next/no-img-element -- the ministry's own private picture, served by its access-checked address */}
            <img src={settings.logo!} alt="" className="size-16 rounded-full border object-cover" /></FromProfile>
            : <EventCoverPicker variant="square" invalid={photoMissing} namespace="LinkInBio.cover" endpoint={`${endpoint}/photo`} saved coverFileId={photo.fileId} version={version} url={photo.url} onUrlFailed={photo.failed} onChange={photo.onChange} onBusyChange={onBusyChange} />}
          {!followsPhoto && settings.logo !== null && <UseProfile busy={clearing} onClick={() => void takeProfilePicture("photo", photo)} />}
          {clearFailed && <p className="text-sm text-destructive" role="alert">{clearFailed}</p>}
          {photoMissing && <p className="text-sm text-destructive" role="alert">{t("publishing.checkPhoto")}</p>}
          <RadioGroup value={definition.photoAlign} onValueChange={(value) => setDefinition({ photoAlign: value as BioDefinition["photoAlign"] })} className="grid grid-cols-2 gap-2" aria-label={t("profile.photoAlign")}>
            {bioPhotoAligns.map((value) => <Label key={value} htmlFor={`bio-align-${value}`} className="flex min-h-11 items-center gap-3 rounded-md border px-3 font-normal">
              <RadioGroupItem id={`bio-align-${value}`} value={value} className={tapArea.box} />{t(`profile.aligns.${value}`)}</Label>)}
          </RadioGroup>
        </ProfileRow>
        </>}
        <ProfileRow title={t("profile.name")} htmlFor={followsName ? undefined : "bio-name"}>
          {followsName ? <FromProfile stacked onUseAnother={() => setOwn({ ...own, name: true })}><span id="bio-name" className="break-words text-sm font-medium">{settings.name}</span></FromProfile>
            : <><Field data-invalid={nameMissing || undefined}>
              <Input id="bio-name" className="min-h-11" maxLength={bioLimits.name} placeholder={settings.name ?? undefined} value={definition.name} aria-invalid={nameMissing || undefined} onChange={(e) => setDefinition({ name: e.target.value })} />
              {nameMissing && <FieldError>{t("publishing.checkName")}</FieldError>}</Field>
              {settings.name !== null && <UseProfile onClick={() => { setOwn({ ...own, name: false }); setDefinition({ name: "" }); }} />}</>}
        </ProfileRow>
        <ProfileRow title={t("profile.bio")} htmlFor={followsBio ? undefined : "bio-bio"}>
          {followsBio ? <FromProfile stacked onUseAnother={() => setOwn({ ...own, bio: true })}><span className="text-sm font-medium" data-bio-followed-bio>{settings.bio}</span></FromProfile>
            : <><Input id="bio-bio" className="min-h-11" maxLength={bioLimits.bioLine} value={definition.bio} onChange={(e) => setDefinition({ bio: e.target.value.replace(/[\r\n]+/g, " ") })} />
              <p className="text-xs text-muted-foreground" aria-live="polite">{t("profile.bioCount", { count: definition.bio.length, max: bioLimits.bioLine })}</p>
              {settings.bio !== null && <UseProfile onClick={() => { setOwn({ ...own, bio: false }); setDefinition({ bio: "" }); }} />}</>}
        </ProfileRow>
      </div>
    </FormSection>
    <FormSection title={<span className="text-base font-semibold">{t("links.socials")}</span>}>
      <RadioGroup value={definition.iconStyle} onValueChange={(value) => setDefinition({ iconStyle: value as BioDefinition["iconStyle"] })} className="grid grid-cols-2 gap-2" aria-label={t("profile.iconStyle")}>
        {bioIconStyles.map((value) => <Label key={value} htmlFor={`bio-icons-${value}`} className="flex min-h-11 items-center gap-3 rounded-md border px-3 font-normal">
          <RadioGroupItem id={`bio-icons-${value}`} value={value} className={tapArea.box} /><NetworkMark network="instagram" colored={value === "color"} />{t(`profile.iconStyles.${value}`)}</Label>)}
      </RadioGroup>
      {followsSocials ? <FromProfile onUseAnother={() => setOwn({ ...own, socials: true })}><span className="text-sm font-medium" data-bio-followed-socials>{settings.socials.map((social) => t(`networks.${social.network}`)).join(", ")}</span></FromProfile> : <>
      <ul className="space-y-3">{definition.socials.map((social, index) => { const bad = touched && issues[`social:${social.network}`]; return <li key={social.network} className="grid items-end gap-3 sm:grid-cols-[12rem_minmax(0,1fr)_auto]" data-bio-social={social.network}>
        <Field><FieldLabel htmlFor={`sn-${index}`}>{t("links.network")}</FieldLabel>
          <NativeSelect id={`sn-${index}`} className="min-h-11 w-full" value={social.network} onChange={(e) => updateSocial(index, { network: e.target.value as typeof social.network })}>
            {bioNetworks.filter((n) => n === social.network || !taken.includes(n)).map((n) => <option key={n} value={n}>{t(`networks.${n}`)}</option>)}</NativeSelect></Field>
        <Field data-invalid={bad ? true : undefined}><FieldLabel htmlFor={`su-${index}`}>{t("links.socialUrl")}</FieldLabel>
          <Input id={`su-${index}`} type="url" inputMode="url" className="min-h-11" maxLength={bioLimits.url} value={social.url} aria-invalid={bad ? true : undefined} onChange={(e) => updateSocial(index, { url: e.target.value })} onBlur={(e) => { if (e.target.value) updateSocial(index, { url: withHttps(e.target.value) }); }} />
          {bad && <FieldError>{t("links.urlProblem")}</FieldError>}</Field>
        <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("links.removeSocial", { network: t(`networks.${social.network}`) })} onClick={() => setDefinition({ socials: definition.socials.filter((_, i) => i !== index) })}><Trash2 aria-hidden="true" /></Button>
      </li>; })}</ul>
      <div><Button type="button" variant="outline" className="min-h-11" disabled={definition.socials.length >= bioLimits.socials} onClick={() => { const next = bioNetworks.find((n) => !taken.includes(n)); if (next) setDefinition({ socials: [...definition.socials, { network: next, url: "https://" }] }); }}><Plus aria-hidden="true" />{t("links.addSocial")}</Button></div>
      {settings.socials.length > 0 && <UseProfile onClick={() => { setOwn({ ...own, socials: false }); setDefinition({ socials: [] }); }} />}
      </>}
    </FormSection>
  </>;
}
