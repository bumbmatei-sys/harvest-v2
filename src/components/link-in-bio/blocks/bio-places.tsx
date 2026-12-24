/** Harvest-owned: the Locations and Contact blocks, filled only from the public facts kept in Settings. Reuses the page's contact cards; no kit code. */
"use client";
import { useLocale, useTranslations } from "next-intl";
import { Globe, MapPin, Navigation } from "lucide-react";
import { CardRow, CardRows, RowIcon } from "@/components/cards/rows";
import { BioContact } from "@/components/link-in-bio/blocks/bio-contact";
import { appleMapsLink, geoLink, googleMapsLink, mapsPlatform } from "@/lib/directions";
import type { BioPlace, BioViewBlock } from "@/lib/link-in-bio";

const action = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-muted px-4 text-sm font-medium outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50";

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
  return <a href={googleMapsLink(to)} target="_blank" rel="nofollow noopener noreferrer" referrerPolicy="no-referrer" {...inert} onClick={open} className="grid size-11 place-items-center rounded-full bg-muted outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50">
    <Navigation className="size-5" aria-hidden="true" /><span className="sr-only">{t("directions")} </span><span className="sr-only">{`${place.name} ${t("openLink")}`}</span></a>;
}

export function BioPlaces({ title, places, onOpen, inert }: { title: string; places: BioPlace[]; onOpen?: (event: React.MouseEvent) => void; inert?: { tabIndex?: number } }) {
  const t = useTranslations("LinkInBio.public"), locale = useLocale();
  // Times are the church's own wall clock, so they are formatted as they are; 1 January 2024 was a Monday.
  const weekday = (day: number) => new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, day)));
  const clock = (time: string) => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(`2024-01-01T${time}:00Z`));
  return <section aria-label={title || t("locationLabel")} className="space-y-2.5" data-bio-places>
    {title && <h2 className="px-1 text-[15px] font-bold">{title}</h2>}
    <CardRows>{places.map((place, index) => <CardRow key={`${place.name}-${index}`} level={3} extra={{ "data-bio-place": "" }} lead={<RowIcon icon={MapPin} tone="blue" />} title={place.name}
      line={<span className="block whitespace-normal break-words">{place.address}
        {place.services.map((service, at) => <span key={`s${at}`} className="block text-foreground" suppressHydrationWarning>{t("serviceLine", { day: weekday(service.day), time: clock(service.time), name: service.name })}</span>)}
        {place.times.map((line, at) => <span key={`t${at}`} className="block text-foreground">{line}</span>)}</span>}
      action={<Directions place={place} onOpen={onOpen} inert={inert} />} />)}</CardRows>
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
