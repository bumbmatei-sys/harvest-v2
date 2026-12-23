import { formatDay, formatTime } from "./event-view";

/** One listed public event, as Discover may show it: what the public page already shows, nothing about people. */
export type DiscoverEvent = { id: string; title: string; startsAt: string; endsAt: string; timeZone: string; online: boolean; place: string | null; host: string; handle: string; slug: string };
/** One page of the search; `failed` when it could not be read. */
export type DiscoverEventPage = { items: DiscoverEvent[]; next: string | null; failed?: true };
export const eventWindows = ["upcoming", "week", "month"] as const;
export type EventWindow = (typeof eventWindows)[number];

/** A card's time: `10:00 AM – 12:00 PM` in the event's own zone, with the zone's name only when it isn't the reader's, and the end's day when it ends on another. */
export function discoverEventTime(event: Pick<DiscoverEvent, "startsAt" | "endsAt" | "timeZone">, locale: string, clocks: string, readerZone: string | null, now: number) {
  const { startsAt, endsAt, timeZone } = event;
  const otherDay = formatDay(startsAt, timeZone, locale) !== formatDay(endsAt, timeZone, locale);
  // The date tile has no year, so another year's event says it in the line.
  const year = (value: string | number) => new Intl.DateTimeFormat("en", { timeZone, year: "numeric" }).format(new Date(value));
  const date = year(startsAt) !== year(now) ? `${formatDay(startsAt, timeZone, locale, now)} · ` : "";
  return `${date}${formatTime(startsAt, timeZone, clocks)} – ${otherDay ? `${formatDay(endsAt, timeZone, locale, now)} ` : ""}${formatTime(endsAt, timeZone, clocks, readerZone !== timeZone)}`;
}
