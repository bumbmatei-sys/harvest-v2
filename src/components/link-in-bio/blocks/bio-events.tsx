/** Harvest-owned, from the drawings of 24 Dec 2026: the next event as a big card, the others as rows with their day, and "See all". */
"use client";
import { useLocale, useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { CardPicture, wholeLink } from "@/components/cards/card-parts";
import { Card } from "@/components/ui/card";
import { formatTime } from "@/lib/event-view";
import type { BioEventCard } from "@/lib/link-in-bio";
import { cn } from "@/lib/utils";

/** The month over the day, in the event's own time zone: light blue with blue text, as drawn. */
export function EventDay({ event, className }: { event: BioEventCard; className?: string }) {
  const locale = useLocale(), at = new Date(event.startsAt);
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...options, timeZone: event.timeZone }).format(at);
  return <span className={cn("grid h-14 w-13 shrink-0 place-content-center rounded-2xl bg-[var(--initials-blue-bg)] text-[var(--initials-blue)] text-center text-xs leading-tight font-bold uppercase", className)}>
    {part({ month: "short" })}<span className="text-xl">{part({ day: "numeric" })}</span></span>;
}

export function useEventLine() {
  const t = useTranslations("LinkInBio.public"), locale = useLocale();
  // A repeating event says how it repeats ("Every Saturday") where a single one says where.
  return (event: BioEventCard) => [formatTime(event.startsAt, event.timeZone, locale, true), event.repeats
    ? t("repeats", { frequency: event.repeats, day: new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: event.timeZone }).format(new Date(event.startsAt)) })
    : event.online ? t("online") : event.location].filter(Boolean).join(" · ");
}

export function EventRowBody({ event }: { event: BioEventCard }) {
  const line = useEventLine();
  return <><EventDay event={event} />
    <span className="min-w-0 flex-1 text-start"><span className="line-clamp-2 text-[15px] leading-snug font-semibold break-words">{event.title}</span>
      <span className="line-clamp-2 break-words text-[13px] text-muted-foreground" suppressHydrationWarning>{line(event)}</span></span></>;
}

export function BioEvents({ title, handle, events, seeAll, preview = false, onOpen, headingLevel = 2, beside = false }: {
  title: string; handle: string; events: BioEventCard[]; seeAll: boolean; preview?: boolean; onOpen?: (event: React.MouseEvent) => void; headingLevel?: 1 | 2; /** A wide list page: the picture beside the words. */ beside?: boolean;
}) {
  const t = useTranslations("LinkInBio.public"), line = useEventLine();
  const [first, ...rest] = events;
  if (!first) return null;
  const Title = `h${headingLevel + 1}` as "h2" | "h3";
  const page = `/@${encodeURIComponent(handle)}`, stop = preview ? (event: React.MouseEvent) => event.preventDefault() : undefined;
  const link = (event: BioEventCard) => ({ href: `${page}/events/${event.slug}`, onClick: preview ? stop : onOpen, tabIndex: preview ? -1 : undefined });
  return <section aria-label={title || t("eventsLabel")} className="space-y-2.5" data-bio-events>
    {(title || seeAll) && <div className="flex items-center justify-between gap-3 px-1">
      {title ? <h2 className="min-w-0 truncate text-[15px] font-bold">{title}</h2> : <span />}
      {seeAll && <a href={`${page}/events`} onClick={stop} tabIndex={preview ? -1 : undefined} data-bio-see-all=""
        className="-my-3 inline-flex min-h-11 items-center gap-1 rounded-md text-[13px] font-semibold text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{t("seeAll")}<ChevronRight className="size-4" aria-hidden="true" /></a>}
    </div>}
    <a {...link(first)} className={cn("block rounded-xl", wholeLink)} data-bio-event="feature">
      <Card className={cn("relative gap-0 overflow-hidden border-0 py-0", beside && "@2xl:flex-row")}>
        <CardPicture picture={first.cover ? `${page}/events/${first.slug}/cover` : null} seed={first.slug} className={cn("aspect-[15/8]", beside && "@2xl:aspect-auto @2xl:min-h-48 @2xl:w-1/2 @2xl:shrink-0")} />
        <EventDay event={first} className="absolute start-3 top-3 bg-card text-foreground shadow-soft" />
        <div className={cn("min-w-0 px-4 py-3", beside && "@2xl:self-center")}>
          <Title className="text-[17px] leading-snug font-bold break-words">{first.title}</Title>
          <p className="mt-1 text-[13px] text-muted-foreground" suppressHydrationWarning>{line(first)}</p>
        </div>
      </Card>
    </a>
    {rest.length > 0 && <Card className="gap-0 border-0 py-0"><ul className="divide-y px-3">{rest.map((event) => <li key={event.slug}>
      <a {...link(event)} className="flex min-h-14 items-center gap-3 rounded-lg py-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-bio-event="row"><EventRowBody event={event} /><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /></a>
    </li>)}</ul></Card>}
  </section>;
}
