/** Derived from Shadcn UI Kit item contact10 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Link in bio rework). Visual reference only; local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { MapPin, Navigation } from "lucide-react";
import { CardRow, CardRows, RowIcon } from "@/components/cards/rows";
import { mapsHref } from "@/lib/link-in-bio";

/** Location: an address row with "Open in maps". No map is embedded and nothing is requested from a map service until the visitor taps. */
export function BioLocation({ label, address, onOpen, inert }: { label: string; address: string; onOpen?: (event: React.MouseEvent) => void; inert?: { tabIndex?: number } }) {
  const t = useTranslations("LinkInBio.public");
  return <section aria-label={label || t("locationLabel")} data-bio-location>
    <CardRows><CardRow level={3} lead={<RowIcon icon={MapPin} tone="blue" />} title={label || t("locationLabel")} line={<span className="block whitespace-pre-line break-words">{address}</span>}
      action={<a href={mapsHref(address)} target="_blank" rel="nofollow noopener noreferrer" {...inert} onClick={onOpen}
        className="grid size-11 place-items-center rounded-full bg-muted outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <Navigation className="size-5" aria-hidden="true" /><span className="sr-only">{t("openInMaps")} {t("openLink")}</span></a>} /></CardRows>
  </section>;
}
