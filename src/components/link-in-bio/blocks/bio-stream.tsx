/** Harvest-owned, from the drawings of 24 Dec 2026: the live or announced livestream as a card with its badge; Watch only while live, View before, on the shared media card. */
"use client";
import { useLocale, useTranslations } from "next-intl";
import { MediaCard } from "@/components/cards/media-cards";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/lib/event-view";
import type { BioStream } from "@/lib/link-in-bio";

export function BioStreamCard({ title, handle, stream, preview, onOpen }: { title: string; handle: string; stream: BioStream; preview: boolean; onOpen?: (event: React.MouseEvent) => void }) {
  const t = useTranslations("LinkInBio.public"), locale = useLocale(), zone = stream.timeZone ?? "UTC";
  const stop = preview ? (event: React.MouseEvent) => event.preventDefault() : undefined;
  // The address decides where to go: a signed-in member to the stream, everyone else to the community's public page.
  const link = { href: `/@${encodeURIComponent(handle)}/live/${stream.id}`, onClick: preview ? stop : onOpen, tabIndex: preview ? -1 : undefined };
  const day = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: zone }).format(new Date(stream.startsAt));
  return <section aria-label={title || t("streamLabel")} className="space-y-2.5" data-bio-stream={stream.live ? "live" : "announced"}>
    {title && <h2 className="px-1 text-[15px] font-bold">{title}</h2>}
    <MediaCard seed={stream.id} title={stream.title} level={title ? 3 : 2} link={link}
      badge={stream.live ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--live-red)] px-3 py-1 text-xs font-bold text-[var(--live-red-fg)]"><span className="size-1.5 rounded-full bg-[var(--live-red-fg)] motion-safe:animate-pulse" aria-hidden="true" />{t("liveNow")}</span> : null}
      line={<span className="block whitespace-normal break-words" suppressHydrationWarning>{[stream.live ? "" : day, formatTime(stream.startsAt, zone, locale, true)].filter(Boolean).join(" · ")}</span>}
      action={<Button asChild data-accent-action="" className="min-h-11 rounded-full px-5"><a {...link} tabIndex={-1} aria-hidden="true">{stream.live ? t("watch") : t("view")}</a></Button>} />
  </section>;
}
