/** Harvest-owned composition, no kit code: the shared EventCard in a grid, with the shared EmptyState. */
"use client";
import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { EventCard } from "@/components/events/event-card";
import { cn } from "@/lib/utils";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneItemList, type PhoneItem } from "@/components/phone-nav/phone-item-list";
import { formatDay, formatTime } from "@/lib/event-view";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { discoverEventTime, type DiscoverEvent } from "@/lib/discover-events";
import type { EventItem } from "@/lib/event-view";

export const discoverEventHref = (event: Pick<DiscoverEvent, "handle" | "slug">) => `/l/${encodeURIComponent(event.handle)}/events/${encodeURIComponent(event.slug)}`;
const asItem = (event: DiscoverEvent): EventItem => ({ id: event.id, title: event.title, description: "", timeZone: event.timeZone, startsAt: event.startsAt, endsAt: event.endsAt, updatedAt: event.startsAt,
  status: "published", version: 0, capacity: null, available: null, rsvp: null, rsvpVersion: 0, canClaimSeat: false, reminderMinutes: null });

const never = () => () => {};
/** The reader's own zone, known only in the browser: until then every card names its zone. */
const useReaderZone = () => useSyncExternalStore(never, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => null);

/** Public events as cards; each opens its public page, where the RSVP lives. */
export function DiscoverEventCards({ events, now, clocks }: { events: readonly DiscoverEvent[]; now: number; clocks?: string }) {
  const t = useTranslations("DiscoverScreens.events"), locale = useLocale(), zone = useReaderZone();
  return <ul className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3" data-discover-events="">{events.map((event) => <li key={event.id} className="min-w-0">
    <EventCard event={asItem(event)} now={now} clocks={clocks} href={discoverEventHref(event)} tile="calendar" className="h-full rounded-2xl shadow-soft"
      time={discoverEventTime(event, locale, clocks ?? locale, zone, now)}
      line={[event.host, event.online ? t("online") : event.place].filter(Boolean).join(" · ")} />
  </li>)}</ul>;
}

/** Rows without lines, 60px apart, starting at the heading's edge: the same as the other groups of the phone's Discover. */
export const discoverRows = "divide-y-0 [&_[data-slot=item-title]_a]:leading-6 [&_[data-slot=item]]:min-h-[60px] [&_[data-slot=item]]:px-0! [&_[data-slot=item]]:py-1.5 [&_[data-slot=item-media]]:size-8";

/** The time with its zone and the church do not fit one line on a narrow phone: the muted line takes a second one. */
const wholeLine = "[&_[data-slot=item-description]]:text-wrap [&_[data-slot=item-description]_span]:whitespace-normal [&_[data-slot=item-description]_span]:break-words";

/** A phone's events: the orange calendar tile, the title, "Sunday · 11:00" (the date from a week out) and the church, whole. */
export function DiscoverEventRows({ events, now, clocks }: { events: readonly DiscoverEvent[]; now: number; clocks?: string }) {
  const t = useTranslations("DiscoverScreens"), locale = useLocale();
  const when = (event: DiscoverEvent) => {
    const zone = { timeZone: event.timeZone }, day = (value: number | string) => new Intl.DateTimeFormat("en-CA", { ...zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
    const ahead = (Date.parse(day(event.startsAt)) - Date.parse(day(now))) / 86_400_000;
    const at = new Date(event.startsAt), year = (value: number | string) => day(value).slice(0, 4);
    const date = ahead >= 0 && ahead <= 6 ? new Intl.DateTimeFormat(locale, { ...zone, weekday: "long" }).format(at)
      : year(event.startsAt) !== year(now) ? formatDay(event.startsAt, event.timeZone, locale, now)
      : new Intl.DateTimeFormat(locale, { ...zone, day: "numeric", month: "short" }).format(at);
    return t("phone.when", { day: date, time: formatTime(event.startsAt, event.timeZone, clocks ?? locale, true) });
  };
  return <div data-discover-events=""><PhoneItemList flat label={t("events.shelf")} className={cn(discoverRows, wholeLine)} items={events.map((event): PhoneItem => ({ id: event.id, bareIcon: true,
    icon: <AppTile app={phoneAppPresentation("events")} />, title: event.title, meta: `${when(event)} · ${event.host}`, href: discoverEventHref(event),
    actions: <ChevronRight aria-hidden="true" className="text-muted-foreground size-4 rtl:rotate-180" />, data: { "data-discover-row": "events" } }))} /></div>;
}

/** The "All" view's short row of upcoming events. */
export function DiscoverEventShelf({ events, now, clocks, seeAll }: { events: readonly DiscoverEvent[]; now: number; clocks?: string; seeAll: string }) {
  const t = useTranslations("DiscoverScreens.events");
  return <section aria-labelledby="discover-events" className="space-y-3" data-discover-event-shelf="">
    <header className="flex items-center justify-between gap-3">
      <h2 id="discover-events" className="text-sm font-normal text-muted-foreground lg:text-lg lg:leading-tight lg:font-semibold lg:text-foreground">{t("shelf")}</h2>
      <Link href={seeAll} prefetch={false} className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline">{t("seeAll")}</Link>
    </header>
    <DiscoverEventCards events={events} now={now} clocks={clocks} />
  </section>;
}
