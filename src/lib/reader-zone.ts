import { isValidTimeZone } from "@/lib/time-zone";

/**
 * Whose clock a time is shown on (23 Dec 2026). Something that happened (a message, an edit, a comment, a check-in) reads in the reader's own zone.
 * Something that takes place (an event, a service, a scheduled broadcast) reads in the ministry's zone, naming it only when the reader's differs.
 * The reader's zone is kept in a cookie so the server and the browser print the same thing.
 */
export const zoneCookie = "harvest-tz";
export const readerZoneFrom = (value: string | null | undefined) => (value && isValidTimeZone(value) ? value : undefined);

const offset = (at: Date, timeZone: string) => new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(at).find((part) => part.type === "timeZoneName")?.value;

/** Date and time for something that takes place in `timeZone`; the zone is named when the reader's clock shows another time, or is not known yet. */
export function takesPlace(at: Date, timeZone: string, reader: string | undefined): Intl.DateTimeFormatOptions {
  const same = reader !== undefined && offset(at, reader) === offset(at, timeZone);
  return { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone, ...(same ? {} : { timeZoneName: "short" }) };
}
