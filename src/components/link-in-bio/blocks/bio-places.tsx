/** Harvest-owned: the Locations and Contact blocks, filled only from the public facts kept in Settings. Reuses the page's contact cards; no kit code. */
"use client";
import { useLocale, useTranslations } from "next-intl";
import { Globe, MapPin, Navigation } from "lucide-react";
import { BioContact } from "@/components/link-in-bio/blocks/bio-contact";
import { appleMapsLink, geoLink, googleMapsLink, mapsPlatform } from "@/lib/directions";
import type { BioPlace, BioViewBlock } from "@/lib/link-in-bio";

const action = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border px-4 text-sm font-medium outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50";

/** Directions open in the visitor's own maps app. Nothing is requested from a map service, and their position is never read, until they tap. */
function Directions({ place, onOpen, inert }: { place: BioPlace; onOpen?: (event: React.MouseEvent) => void; inert?: { tabIndex?: number } }) {
  const t = useTranslations("LinkInBio.public");
  const to = { name: place.name, address: place.address, pin: null };
  function open(event: React.MouseEvent) {
    onOpen?.(event);
    if (event.defaultPrevented) return;
    const platform = mapsPlatform(navigator.userAgent, navigator.maxTouchPoints);
    if (platform === "other") return;
    event.preventDefault();
    if (platform === "android") window.location.assign(geoLink(to));
    else window.open(appleMapsLink(to), "_blank", "noopener,noreferrer");
  }
  return <a href={googleMapsLink(to)} target="_blank" rel="nofollow noopener noreferrer" referrerPolicy="no-referrer" {...inert} onClick={open} className={action}>
    <Navigation className="size-4" aria-hidden="true" />{t("directions")}<span className="sr-only">{`${place.name} ${t("openLink")}`}</span></a>;
}

export function BioPlaces({ title, places, onOpen, inert }: { title: string; places: BioPlace[]; onOpen?: (event: React.MouseEvent) => void; inert?: { tabIndex?: number } }) {
  const t = useTranslations("LinkInBio.public"), locale = useLocale();
  // Times are the church's own wall clock, so they are formatted as they are; 1 January 2024 was a Monday.
  const weekday = (day: number) => new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, day)));
  const clock = (time: string) => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(`2024-01-01T${time}:00Z`));
  return <section aria-label={title || t("locationLabel")} className="space-y-3 rounded-2xl bg-card p-4 text-card-foreground shadow-soft" data-bio-places>
    {title && <h2 className="text-base font-semibold">{title}</h2>}
    {places.map((place, index) => <div key={`${place.name}-${index}`} className="flex flex-col gap-3 border-t pt-3 first-of-type:border-t-0 first-of-type:pt-0 @md:flex-row @md:items-start" data-bio-place>
      <MapPin className="hidden size-5 shrink-0 text-muted-foreground @md:block" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="break-words text-sm font-semibold">{place.name}</p>
        <address className="break-words text-sm not-italic text-muted-foreground">{place.address}</address>
        {(place.services.length > 0 || place.times.length > 0) && <ul className="space-y-0.5 text-sm">
          {place.services.map((service, at) => <li key={`s${at}`} className="break-words" suppressHydrationWarning>{t("serviceLine", { day: weekday(service.day), time: clock(service.time), name: service.name })}</li>)}
          {place.times.map((line, at) => <li key={`t${at}`} className="break-words">{line}</li>)}
        </ul>}
      </div>
      <Directions place={place} onOpen={onOpen} inert={inert} />
    </div>)}
  </section>;
}

export function BioReach({ block, onOpen, inert }: { block: Extract<BioViewBlock, { type: "contacts" }>; onOpen?: (event: React.MouseEvent) => void; inert?: { tabIndex?: number } }) {
  const t = useTranslations("LinkInBio.public");
  const links = [...(block.website ? [{ key: "website", url: block.website, label: t("website") }] : []), ...block.socials.map((social) => ({ key: social.network, url: social.url, label: social.network }))];
  return <section aria-label={block.title || t("contactLabel")} className="space-y-3" data-bio-reach>
    {block.title && <h2 className="text-base font-semibold">{block.title}</h2>}
    {(block.email || block.phone) && <BioContact email={block.email} phone={block.phone} whatsapp="" onOpen={onOpen} inert={inert} />}
    {links.length > 0 && <div className="flex flex-wrap gap-2">
      {links.map((item) => <a key={item.key} href={item.url} target="_blank" rel="nofollow noopener noreferrer ugc" {...inert} onClick={onOpen} className={`${action} bg-card capitalize text-card-foreground`} data-bio-reach-link={item.key}>
        {item.key === "website" && <Globe className="size-4" aria-hidden="true" />}{item.label}</a>)}
    </div>}
  </section>;
}
