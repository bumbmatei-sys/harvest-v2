// The public ministry page (view model and pure helpers, client-safe). Built only from fields a visitor may see; nothing here is fetched.
import type { SeriesFrequency } from "./event-series";
export type PublicEvent = {
  id: string; slug: string; title: string; description: string; startsAt: string; endsAt: string; timeZone: string;
  online: boolean; location: string | null; capacity: number | null; going: number | null;
  /** A full event keeps a waiting list. */
  waitlist?: boolean; full?: boolean;
  /** A repeating event: how it repeats and its listed dates still to come. */
  repeats?: SeriesFrequency; dates?: { slug: string; startsAt: string; cancelled: boolean }[];
};
export type PublicMinistryModel = {
  handle: string; name: string; tagline: string; about: string; location: string | null;
  logoUrl: string | null; coverUrl: string | null; shareUrl: string; giveHref: string | null; events: PublicEvent[]; signedIn: boolean;
};
export type EventFilter = "all" | "inPerson" | "online";

export const eventMatches = (event: PublicEvent, filter: EventFilter) => filter === "all" || (filter === "online") === event.online;

/** Day and short month in the event's own time zone (the date box), and a readable date and time with the zone. */
export function eventParts(event: Pick<PublicEvent, "startsAt" | "timeZone">, locale = "en") {
  const at = new Date(event.startsAt), zone = { timeZone: event.timeZone };
  return {
    day: new Intl.DateTimeFormat(locale, { ...zone, day: "2-digit" }).format(at),
    month: new Intl.DateTimeFormat(locale, { ...zone, month: "short" }).format(at).toUpperCase(),
    time: new Intl.DateTimeFormat(locale, { ...zone, hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(at),
    full: new Intl.DateTimeFormat(locale, { ...zone, dateStyle: "long", timeStyle: "short" }).format(at),
  };
}
const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);
/** The first sentence-sized piece of the description, for the hero line. */
export function taglineOf(description: string, max = 90) {
  const first = description.trim().split(/(?<=[.!?])\s/)[0] ?? "";
  return first.length <= max ? first : `${words(first).reduce((out, w) => (out + " " + w).length <= max - 1 ? (out + " " + w).trim() : out, "")}…`;
}
export const initialsOf = (name: string) => words(name).slice(0, 2).map(w => Array.from(w)[0] ?? "").join("").toUpperCase() || "·";
