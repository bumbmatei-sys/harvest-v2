/** One event as a visitor sees it (founder's drawing, docs/design/reference/events): the public page and the editor's preview. Harvest composition of shared tiles; presentational. */
"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { PreviewCard } from "@/components/builder/preview-card";
import { CalmCover, type CalmCoverVariant } from "@/components/cards/calm-cover";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarDays, ChevronRight, Clock, MapPin, Plus, Video, type LucideIcon } from "lucide-react";
import { placeLines, useEventWhen } from "@/components/events/event-when";
import { AppTile } from "@/components/phone-nav/app-dock";
import type { PhoneTone } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";

const addClass = "-me-1 flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
export const eventCard = "overflow-hidden rounded-[18px] border border-border bg-card shadow-soft";

/** A small month and day tile. */
export function DayTile({ at, timeZone, current, cancelled, className }: { at: string; timeZone: string; current?: boolean; cancelled?: boolean; className?: string }) {
  const format = useFormatter();
  return <span className={cn("flex w-14 shrink-0 flex-col items-center rounded-[14px] border border-border bg-card py-2 leading-none", current && "border-primary bg-primary text-primary-foreground", cancelled && "text-muted-foreground line-through", className)}>
    <span className={cn("text-xs font-semibold uppercase", !current && "text-muted-foreground")}>{format.dateTime(new Date(at), { month: "short", timeZone })}</span>
    <span className="mt-1 text-xl font-bold">{format.dateTime(new Date(at), { day: "numeric", timeZone })}</span>
  </span>;
}

/** The event's picture; without one, the calm landscape that is this event's everywhere (the seed is its id). */
export function CoverArt({ url, seed, variant, onError, className, testId }: { url: string | null; seed: string; variant?: CalmCoverVariant; onError?: () => void; className?: string; testId?: string }) {
  const picture = useRef<HTMLImageElement>(null), failed = useRef(onError);
  useEffect(() => { failed.current = onError; });
  // A picture that failed before the page was live raised its error with nobody listening.
  useEffect(() => { if (picture.current?.complete && !picture.current.naturalWidth) failed.current?.(); }, [url]);
  // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed address from the server; not optimisable
  return url ? <img ref={picture} src={url} alt="" onError={onError} className={cn("w-full object-cover", className)} data-testid={testId} />
    : <div className={cn("w-full overflow-hidden", className)}><CalmCover seed={seed} variant={variant} /></div>;
}

function Line({ icon, tone, title, detail, end, href, label, faded }: { faded?: boolean; icon: LucideIcon; tone: PhoneTone; title: string; detail?: string; end?: ReactNode; href?: string; label?: string }) {
  const body = <><AppTile app={{ icon, tone }} className={cn("size-9", faded && "opacity-60")} />
    <span className="min-w-0 flex-1"><span className={cn("block text-sm font-medium break-words", faded && "text-muted-foreground")} suppressHydrationWarning>{title}</span>{detail && <span className="block whitespace-pre-line text-xs text-muted-foreground" suppressHydrationWarning>{detail}</span>}</span>{end}</>;
  const row = "flex min-h-14 items-center gap-3 border-b border-[var(--hv-row-line)] px-3 py-2 last:border-b-0";
  return href ? <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className={cn(row, "outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50")}>{body}</a> : <div className={row}>{body}</div>;
}

export type VisitorDate = { key: string; startsAt: string; cancelled: boolean; current: boolean; href?: string };

export function VisitorEvent({ cover, title, ministry, startsAt, endsAt, timeZone, place, directionsHref, onAddToCalendar, calendarHref, repeats, dates, description, children, heading: Heading = "h2", wide = false, framed = false, eyebrow, notice, answer }: {
  /** A state above the title ("Cancelled"), in place of the price chip, and the words that go before the date. */ eyebrow?: ReactNode; notice?: ReactNode;
  /** The page of someone who has answered, or of a cancelled event: their answer heads the card, date and place in their colors, the calendar button below. */
  answer?: { row?: ReactNode; online: boolean; onlineHint?: string; /** Said under the place ("120 seats, all taken"). */ seats?: string; /** Date and place of something that will not happen, greyed. */ faded?: boolean };
  cover: ReactNode; title: string; ministry: { name: string; logoUrl: string | null }; startsAt: string | null; endsAt: string | null; timeZone: string;
  place: string | null; directionsHref?: string; onAddToCalendar?: () => void; /** The calendar file at its own address, in place of `onAddToCalendar`. */ calendarHref?: string; repeats?: string; dates?: VisitorDate[]; description: string; children?: ReactNode; heading?: "h1" | "h2";
  /** The public page on a computer: cover and words on the left, date, dates and answer in a card on the right. The editor's preview stays one column. */ wide?: boolean;
  /** The editor's computer preview: inside the shared preview card. */ framed?: boolean;
}) {
  const t = useTranslations("PublicEvent");
  const when = useEventWhen(startsAt, endsAt, timeZone);
  const cover_ = <div className={cn("relative -mb-9", wide && "lg:col-start-1 lg:mb-0 lg:overflow-hidden lg:rounded-[18px]")}>{cover}<span className={cn("absolute end-3 bottom-9 rounded-full bg-card/90 px-3 py-1 text-xs font-semibold", wide && "lg:bottom-3")}>{t("free")}</span></div>;
  const host = <div className="flex min-w-0 items-center gap-2">
    {/* eslint-disable-next-line @next/next/no-img-element -- the ministry's published logo */}
    {ministry.logoUrl ? <img src={ministry.logoUrl} alt="" className="size-7 rounded-full object-cover" /> : <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{ministry.name.slice(0, 1)}</span>}
    <span className="truncate text-sm font-semibold">{ministry.name}</span>
  </div>;
  const who = <div className={cn("relative grid min-w-0 gap-3 rounded-t-[25px] bg-background px-4 pt-5", wide && "lg:col-start-1 lg:rounded-none lg:px-0 lg:pt-0")}>
    <Heading className="text-2xl font-bold tracking-tight break-words">{title}</Heading>
    {host}
    {/* On the public page the words follow the name; the editor's preview keeps them under the dates, as drawn. */}
    {wide && description && <p className="text-sm whitespace-pre-line break-words">{description}</p>}
  </div>;
  const lines = answer && place && !answer.online ? placeLines(place) : null;
  const facts = <div className={eventCard}>
    {answer?.row}
    <Line faded={answer?.faded} icon={answer ? CalendarDays : Clock} tone={answer ? "blue" : "rose"} title={when.title} detail={when.detail}
      end={!answer && (calendarHref ? <a href={calendarHref} download className={addClass}><Plus aria-hidden="true" className="size-4" />{t("addToCalendar")}</a>
        : onAddToCalendar && <button type="button" onClick={onAddToCalendar} className={addClass}><Plus aria-hidden="true" className="size-4" />{t("addToCalendar")}</button>)} />
    {place && <Line faded={answer?.faded} icon={answer?.online ? Video : MapPin} tone={!answer ? "orange" : answer.online ? "violet" : "green"} title={lines?.name ?? place}
      detail={answer?.online ? answer.onlineHint : [lines?.address, answer?.seats].filter(Boolean).join("\n") || (directionsHref ? t("directions") : undefined)} href={directionsHref}
      label={lines?.address && place ? t("directionsTo", { place }) : undefined} end={directionsHref && <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" />} />}
  </div>;
  const others = dates && dates.length > 1 && <nav aria-label={t("otherDates")} className="grid min-w-0 gap-2">
    {repeats && <p className="text-sm font-semibold">{repeats}</p>}
    <ul className="flex gap-2 overflow-x-auto pb-1">{dates.map((date) => <li key={date.key} data-event-date="">
      {date.href && !date.current ? <a href={date.href} className="block rounded-[14px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><DayTile at={date.startsAt} timeZone={timeZone} cancelled={date.cancelled} /></a>
        : <span aria-current={date.current ? "date" : undefined} className="block"><DayTile at={date.startsAt} timeZone={timeZone} current={date.current} cancelled={date.cancelled} /></span>}
    </li>)}</ul>
  </nav>;
  const words = description && <p className="text-sm whitespace-pre-line break-words">{description}</p>;
  const column = "grid min-w-0 content-start gap-3 bg-background px-4";
  if (!wide) return <PreviewCard framed={framed} data-visitor-event="" cover={cover} chip={eyebrow ? undefined : t("free")}>
    {eyebrow && <div>{eyebrow}</div>}
    <Heading className="text-2xl font-bold tracking-tight break-words">{title}</Heading>
    {host}{notice}{facts}{others}{words}{children}
  </PreviewCard>;
  // One column on a phone; from 1024px two, the answer card beside the cover and the words.
  return <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-8 lg:px-4" data-visitor-event="">
    {cover_}{who}
    <div className={cn(column, "lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:rounded-[18px] lg:border lg:border-border lg:bg-card lg:p-4")}>{facts}{others}{children}</div>
  </div>;
}
