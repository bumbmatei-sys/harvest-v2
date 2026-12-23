import { formatDay, formatTime } from "./event-view";

/** One listed public event, as Discover may show it: what the public page already shows, nothing about people. */
export type DiscoverEvent = { id: string; title: string; startsAt: string; endsAt: string; timeZone: string; online: boolean; place: string | null; host: string; handle: string; slug: string };
export const eventWindows = ["upcoming", "week", "month"] as const;
export type EventWindow = (typeof eventWindows)[number];

/** A card's time: `10:00 AM – 12:00 PM` in the event's own zone, with the zone's name only when it isn't the reader's, and the end's day when it ends on another. */
export function discoverEventTime(event: Pick<DiscoverEvent, "startsAt" | "endsAt" | "timeZone">, locale: string, clocks: string, readerZone: string | null) {
  const { startsAt, endsAt, timeZone } = event;
  const otherDay = formatDay(startsAt, timeZone, locale) !== formatDay(endsAt, timeZone, locale);
  return `${formatTime(startsAt, timeZone, clocks)} – ${otherDay ? `${formatDay(endsAt, timeZone, locale)} ` : ""}${formatTime(endsAt, timeZone, clocks, readerZone !== timeZone)}`;
}
