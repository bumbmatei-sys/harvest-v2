import type { PhoneEvent } from "@/components/communities/phone/events";
import { eventPhase, formatLongDay, type EventItem } from "./event-view";

/** The community phone Events screen's rows from the member event list (shared by the community Events tab and the free app's Events tab). */
export function toPhoneEvents(events: readonly EventItem[], now: number, locale: string): PhoneEvent[] {
  const time = (value: string, timeZone: string) => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(new Date(value));
  // The list line: within the coming week the weekday, otherwise day and month; the year only when it isn't this one.
  const when = (value: string, timeZone: string) => {
    const start = new Date(value), format = (options: Intl.DateTimeFormatOptions, date = start) => new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(date);
    const ahead = start.getTime() - now, year = { year: "numeric" } as const;
    const day = ahead >= 0 && ahead < 7 * 86_400_000 ? format({ weekday: "long" }) : format({ day: "numeric", month: "long", ...(format(year) === format(year, new Date(now)) ? {} : year) });
    return `${day} · ${time(value, timeZone)}`;
  };
  return events.filter((event) => event.status === "published").map((event) => {
    const phase = eventPhase(event, now), start = new Date(event.startsAt);
    return { id: event.id, title: event.title, description: event.description, location: event.location ?? null, when: when(event.startsAt, event.timeZone), date: formatLongDay(event.startsAt, event.timeZone, locale), time: `${time(event.startsAt, event.timeZone)}–${time(event.endsAt, event.timeZone)}`,
      month: new Intl.DateTimeFormat(locale, { month: "short", timeZone: event.timeZone }).format(start).replace(".", "").toUpperCase(), day: new Intl.DateTimeFormat(locale, { day: "2-digit", timeZone: event.timeZone }).format(start),
      going: event.capacity !== null && event.available !== null ? event.capacity - event.available : null, capacity: event.capacity, rsvp: event.rsvp, rsvpVersion: event.rsvpVersion,
      full: event.capacity !== null && event.available === 0, canClaimSeat: event.canClaimSeat, open: phase === "upcoming" || phase === "live" };
  });
}
