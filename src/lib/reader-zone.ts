import { isValidTimeZone } from "@/lib/time-zone";

/**
 * Whose clock a time is shown on (23 Dec 2026). Something that happened (a message, an edit, a comment, a check-in) reads in the reader's own zone.
 * Something that takes place (an event, a service, a scheduled broadcast) reads in the ministry's zone, naming it only when the reader's differs.
 * The reader's zone is kept in a cookie so the server and the browser print the same thing.
 */
export const zoneCookie = "harvest-tz";
/** Whether this person's screen was phone-narrow last time, so the server draws the same screen the browser settles on. */
export const narrowCookie = "harvest-narrow";
/** What it was last time, else what the browser says it is (a tablet reads as wide until it has been here once). */
export const narrowFrom = (kept: string | null | undefined, mobileHint: string | null | undefined, userAgent: string | null | undefined) =>
  kept ? kept === "1" : mobileHint ? mobileHint === "?1" : /Mobi/.test(userAgent ?? "");
export const readerZoneFrom = (value: string | null | undefined) => (value && isValidTimeZone(value) ? value : undefined);

const offset = (at: Date, timeZone: string) => new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(at).find((part) => part.type === "timeZoneName")?.value;

/** Date and time for something that takes place in `timeZone`; the zone is named when the reader's clock shows another time, or is not known yet. */
export function takesPlace(at: Date, timeZone: string, reader: string | undefined): Intl.DateTimeFormatOptions {
  const same = reader !== undefined && offset(at, reader) === offset(at, timeZone);
  return { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone, ...(same ? {} : { timeZoneName: "short" }) };
}
