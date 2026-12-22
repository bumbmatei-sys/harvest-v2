/** Harvest-owned composition, no kit code of its own: on a phone it opens in the shared phone drawer (drawer1, free, approved 2026-12-04; for this preview 2026-12-10); the public header is BioCover and BioHeader (profile-block2, free, approved 2026-11-27) and each place is BioLocation (contact10, premium, approved 2026-11-27). Notes: docs/ui-sources.md. */
"use client";
import { useLocale, useTranslations } from "next-intl";
import { byWeek, dayName, serviceReady, weekDays } from "@/lib/church-services";
import { Clock, ExternalLink, Globe, Mail, Phone } from "lucide-react";
import type { BioView } from "@/lib/link-in-bio";
import { addressLine, type MinistryPageDraft } from "@/lib/ministry-page";
import { BioCover, BioHeader } from "@/components/link-in-bio/bio-header";
import { BioLocation } from "@/components/link-in-bio/blocks/bio-location";
import { PhoneDrawer } from "@/components/phone-drawer";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/use-media-query";

/** What a visitor sees: only the fields set to Public, in the public page's own header and location parts. Links do nothing here. */
export function MinistryPagePreview({ open, onOpenChange, draft, logo, cover }: { open: boolean; onOpenChange: (open: boolean) => void; draft: MinistryPageDraft; logo: string | null; cover: string | null }) {
  const t = useTranslations("MinistryPage"), phone = !useMediaQuery("(min-width: 1024px)");
  const shown = (field: keyof MinistryPageDraft["text"]) => draft.text[field].visibility === "public" ? draft.text[field].value.trim() : "";
  const showCover = Boolean(cover) && draft.images.cover.visibility === "public";
  const view = { name: shown("name") || t("preview.unnamed"), bio: shown("tradition"), photoAlign: "center", showCover, socials: [], iconStyle: "outline" } as Pick<BioView, "name" | "bio" | "photoAlign" | "showCover" | "socials" | "iconStyle"> as BioView;
  const contact = [
    { id: "website", icon: Globe, value: shown("website") },
    { id: "email", icon: Mail, value: shown("email") },
    { id: "phone", icon: Phone, value: shown("phone") },
  ].filter((row) => row.value);
  const links = draft.socialLinks.visibility === "public" ? draft.socialLinks.items.filter((link) => link.label.trim() && link.url.trim()) : [];
  const pastor = shown("pastor"), locale = useLocale();
  const weekly = draft.locations.filter((location) => location.visibility === "public").flatMap((location) => byWeek(location.services.filter(serviceReady), weekDays(locale)).map((service) => `${dayName(service.day, locale)} ${service.time} · ${service.name}`));
  const times = draft.serviceTimes.visibility === "public" ? draft.serviceTimes.items.map((time) => time.value.trim()).filter(Boolean) : [];
  const places = draft.locations.filter((location) => location.visibility === "public");
  const description = shown("description");
  const body = <div className="@container flex flex-col gap-5 pb-8">
        {showCover ? <BioCover cover={cover} /> : <div className="h-6" />}
        <div className="flex flex-col gap-5 px-5">
          <BioHeader view={view} photo={draft.images.logo.visibility === "public" ? logo : null} preview Title="h2" />
          {description && <p className="whitespace-pre-line break-words text-center text-sm text-muted-foreground">{description}</p>}
          {contact.length > 0 && <ul className="divide-y rounded-xl border bg-card text-sm">{contact.map((row) => <li key={row.id} className="flex min-h-11 items-center gap-3 px-4 py-2.5">
            <row.icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 break-all">{row.value}</span></li>)}</ul>}
          {links.length > 0 && <ul className="flex flex-col gap-2">{links.map((link) => <li key={link.key}>
            <span className="flex min-h-11 items-center justify-center gap-2 rounded-xl border bg-card px-4 text-sm font-medium">{link.label}<ExternalLink aria-hidden="true" className="size-3.5 text-muted-foreground" /></span></li>)}</ul>}
          {pastor && <p className="text-center text-sm">{pastor}</p>}
          {weekly.length > 0 && <ul aria-label={t("sections.serviceTimes")} className="space-y-1 rounded-xl border bg-card p-4 text-sm">{weekly.map((line, index) => <li key={index}>{line}</li>)}</ul>}
          {times.length > 0 && <section aria-label={t("sections.serviceTimes")} className="rounded-xl border bg-card p-4 text-sm">
            <p className="mb-2 flex items-center gap-2 font-semibold"><Clock aria-hidden="true" className="size-4 text-muted-foreground" />{t("sections.serviceTimes")}</p>
            <ul className="space-y-1 text-muted-foreground">{times.map((time, index) => <li key={index}>{time}</li>)}</ul></section>}
          {places.map((location) => <BioLocation key={location.key} label={location.name} address={addressLine(location)} inert={{ tabIndex: -1 }} onOpen={(event) => event.preventDefault()} />)}
        </div>
      </div>;
  // Phones: the full-screen phone drawer with its back arrow (a native detail view); desktop keeps the side sheet.
  if (phone) return <PhoneDrawer open={open} onOpenChange={onOpenChange} size="full" title={t("preview.title")} data-ministry-preview="">{body}</PhoneDrawer>;
  return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md" aria-describedby={undefined} data-ministry-preview="">
      <SheetHeader className="sr-only"><SheetTitle>{t("preview.title")}</SheetTitle></SheetHeader>
      {body}
    </SheetContent>
  </Sheet>;
}
