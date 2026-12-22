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

/** A label-left row (stacked on a phone): the name of the setting, then its control. */
function ProfileRow({ title, htmlFor, children }: { title: string; htmlFor?: string; children: ReactNode }) {
  return <div className="grid gap-3 py-5 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-8">
    <FieldContent>{htmlFor ? <FieldLabel htmlFor={htmlFor}>{title}</FieldLabel> : <FieldTitle>{title}</FieldTitle>}</FieldContent>
    <div className="flex min-w-0 flex-col gap-3">{children}</div>
  </div>;
}

/** What Settings holds for the header, public facts only. A page follows it until it sets its own. */
export type BioSettingsIdentity = { name: string | null; bio: string | null; socials: BioDefinition["socials"]; logo: string | null; cover: string | null; /** A picture will show, also where this person may not read the file itself. */ hasLogo: boolean };

const socialKey = (list: BioDefinition["socials"]) => list.map((social) => `${social.network} ${social.url}`).sort().join("\n");
/** A value equal to the public one in Settings counts as following it, and is kept empty so a change there shows on the page. */
export function followSettings(definition: BioDefinition, settings: BioSettingsIdentity): BioDefinition {
  return { ...definition,
    name: definition.name.trim() === settings.name ? "" : definition.name,
    bio: definition.bio.trim() === settings.bio ? "" : definition.bio,
    socials: definition.socials.length && socialKey(definition.socials) === socialKey(settings.socials) ? [] : definition.socials };
}

/** "From your ministry profile": what the page follows, with the way to replace it for this page. */
function FromProfile({ children, onUseAnother }: { children: ReactNode; onUseAnother: () => void }) {
  const t = useTranslations("LinkInBio.profile");
  return <div className="flex flex-wrap items-center gap-3" data-bio-from-profile>
    {children}
    <span className="text-sm text-muted-foreground">{t("fromProfile")}</span>
    <Button type="button" variant="outline" className="min-h-11" onClick={onUseAnother}>{t("useAnother")}</Button>
  </div>;
}

type Picture = { fileId: string | null; url: string | null; failed: () => void; onChange: (change: CoverChange) => void };

/**
 * The Profile step of the link in bio editor: cover on or off with a small square upload, the required profile photo and its position, name and the
 * one-line short bio, then the social and website icons in one style for the whole page. Uploads take effect at once (their own requests); text is saved with the draft.
 */
export function BioProfileStep({ definition, setDefinition, endpoint, version, cover, photo, onBusyChange, touched, issues, settings }: {
  definition: BioDefinition; setDefinition: (patch: Partial<BioDefinition>) => void; endpoint: string; version: number; cover: Picture; photo: Picture;
  onBusyChange: (busy: boolean) => void; touched: boolean; issues: Record<string, string>; settings: BioSettingsIdentity;
}) {
  const t = useTranslations("LinkInBio");
  const [own, setOwn] = useState({ name: false, photo: false, cover: false });
  const followsName = !own.name && settings.name !== null && definition.name === "";
  const followsPhoto = !own.photo && !photo.fileId && settings.logo !== null, followsCover = !own.cover && !cover.fileId && settings.cover !== null;
  const nameMissing = touched && !definition.name.trim() && settings.name === null, photoMissing = touched && !photo.fileId && settings.logo === null;
  const taken = definition.socials.map((s) => s.network);
  const updateSocial = (index: number, patch: Partial<BioDefinition["socials"][number]>) => setDefinition({ socials: definition.socials.map((s, i) => i === index ? { ...s, ...patch } : s) });
  return <>
    <FormSection title={<span className="sr-only">{t("steps.profile")}</span>}>
      <div className="divide-y" data-bio-profile>
        <ProfileRow title={t("profile.cover")}>
          <Label htmlFor="bio-cover-on" className="flex min-h-11 items-center gap-3 font-normal"><Switch id="bio-cover-on" className={tapArea.switch} checked={definition.cover} onCheckedChange={(on) => setDefinition({ cover: on })} />{t("profile.coverShow")}</Label>
          {definition.cover && followsCover && <FromProfile onUseAnother={() => setOwn({ ...own, cover: true })}>
            {/* eslint-disable-next-line @next/next/no-img-element -- the ministry's own private picture, served by its access-checked address */}
            <img src={settings.cover!} alt="" className="size-16 rounded-md border object-cover" /></FromProfile>}
          {definition.cover && !followsCover && <EventCoverPicker variant="square" namespace="LinkInBio.banner" endpoint={`${endpoint}/banner`} saved coverFileId={cover.fileId} version={version} url={cover.url} onUrlFailed={cover.failed} onChange={cover.onChange} onBusyChange={onBusyChange} />}
        </ProfileRow>
        <ProfileRow title={t("profile.photoRow")}>
          {followsPhoto ? <FromProfile onUseAnother={() => setOwn({ ...own, photo: true })}>
            {/* eslint-disable-next-line @next/next/no-img-element -- the ministry's own private picture, served by its access-checked address */}
            <img src={settings.logo!} alt="" className="size-16 rounded-full border object-cover" /></FromProfile>
            : <EventCoverPicker variant="square" invalid={photoMissing} namespace="LinkInBio.cover" endpoint={`${endpoint}/photo`} saved coverFileId={photo.fileId} version={version} url={photo.url} onUrlFailed={photo.failed} onChange={photo.onChange} onBusyChange={onBusyChange} />}
          {photoMissing && <p className="text-sm text-destructive" role="alert">{t("publishing.checkPhoto")}</p>}
          <RadioGroup value={definition.photoAlign} onValueChange={(value) => setDefinition({ photoAlign: value as BioDefinition["photoAlign"] })} className="grid grid-cols-2 gap-2" aria-label={t("profile.photoAlign")}>
            {bioPhotoAligns.map((value) => <Label key={value} htmlFor={`bio-align-${value}`} className="flex min-h-11 items-center gap-3 rounded-md border px-3 font-normal">
              <RadioGroupItem id={`bio-align-${value}`} value={value} className={tapArea.box} />{t(`profile.aligns.${value}`)}</Label>)}
          </RadioGroup>
        </ProfileRow>
        <ProfileRow title={t("profile.name")} htmlFor={followsName ? undefined : "bio-name"}>
          {followsName ? <FromProfile onUseAnother={() => setOwn({ ...own, name: true })}><span id="bio-name" className="break-words text-sm font-medium">{settings.name}</span></FromProfile>
            : <><Field data-invalid={nameMissing || undefined}>
              <Input id="bio-name" className="min-h-11" maxLength={bioLimits.name} placeholder={settings.name ?? undefined} value={definition.name} aria-invalid={nameMissing || undefined} onChange={(e) => setDefinition({ name: e.target.value })} />
              {nameMissing && <FieldError>{t("publishing.checkName")}</FieldError>}</Field>
              {settings.name !== null && <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => { setOwn({ ...own, name: false }); setDefinition({ name: "" }); }}>{t("profile.useProfile")}</Button>}</>}
        </ProfileRow>
        <ProfileRow title={t("profile.bio")} htmlFor="bio-bio">
          <Input id="bio-bio" className="min-h-11" maxLength={bioLimits.bioLine} value={definition.bio} onChange={(e) => setDefinition({ bio: e.target.value.replace(/[\r\n]+/g, " ") })} />
          {!definition.bio && settings.bio && <p className="break-words text-sm text-muted-foreground" data-bio-followed-bio>{t("profile.fromProfileValue", { value: settings.bio })}</p>}
          <p className="text-xs text-muted-foreground" aria-live="polite">{t("profile.bioCount", { count: definition.bio.length, max: bioLimits.bioLine })}</p>
        </ProfileRow>
      </div>
    </FormSection>
    <FormSection title={<span className="text-base font-semibold">{t("links.socials")}</span>}>
      <RadioGroup value={definition.iconStyle} onValueChange={(value) => setDefinition({ iconStyle: value as BioDefinition["iconStyle"] })} className="grid grid-cols-2 gap-2" aria-label={t("profile.iconStyle")}>
        {bioIconStyles.map((value) => <Label key={value} htmlFor={`bio-icons-${value}`} className="flex min-h-11 items-center gap-3 rounded-md border px-3 font-normal">
          <RadioGroupItem id={`bio-icons-${value}`} value={value} className={tapArea.box} /><NetworkMark network="instagram" colored={value === "color"} />{t(`profile.iconStyles.${value}`)}</Label>)}
      </RadioGroup>
      {!definition.socials.length && settings.socials.length > 0 && <p className="text-sm text-muted-foreground" data-bio-followed-socials>{t("profile.fromProfileValue", { value: settings.socials.map((social) => t(`networks.${social.network}`)).join(", ") })}</p>}
      <ul className="space-y-3">{definition.socials.map((social, index) => { const bad = touched && issues[`social:${social.network}`]; return <li key={social.network} className="grid items-end gap-3 sm:grid-cols-[12rem_minmax(0,1fr)_auto]" data-bio-social={social.network}>
        <Field><FieldLabel htmlFor={`sn-${index}`}>{t("links.network")}</FieldLabel>
          <NativeSelect id={`sn-${index}`} className="min-h-11 w-full" value={social.network} onChange={(e) => updateSocial(index, { network: e.target.value as typeof social.network })}>
            {bioNetworks.filter((n) => n === social.network || !taken.includes(n)).map((n) => <option key={n} value={n}>{t(`networks.${n}`)}</option>)}</NativeSelect></Field>
        <Field data-invalid={bad ? true : undefined}><FieldLabel htmlFor={`su-${index}`}>{t("links.socialUrl")}</FieldLabel>
          <Input id={`su-${index}`} type="url" inputMode="url" className="min-h-11" maxLength={bioLimits.url} value={social.url} aria-invalid={bad ? true : undefined} onChange={(e) => updateSocial(index, { url: e.target.value })} />
          {bad && <FieldError>{t("links.urlProblem")}</FieldError>}</Field>
        <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("links.removeSocial", { network: t(`networks.${social.network}`) })} onClick={() => setDefinition({ socials: definition.socials.filter((_, i) => i !== index) })}><Trash2 aria-hidden="true" /></Button>
      </li>; })}</ul>
      <div><Button type="button" variant="outline" className="min-h-11" disabled={definition.socials.length >= bioLimits.socials} onClick={() => { const next = bioNetworks.find((n) => !taken.includes(n)); if (next) setDefinition({ socials: [...definition.socials, { network: next, url: "https://" }] }); }}><Plus aria-hidden="true" />{t("links.addSocial")}</Button></div>
    </FormSection>
  </>;
}
