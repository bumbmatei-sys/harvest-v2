import { isSameMonth } from "date-fns";
import type { SeriesFrequency } from "./event-series";

/** Event as the Events API returns it (see src/server/events.ts). Times are instants; `timeZone` is where the event happens. */
export type EventState = "going" | "maybe" | "not_going" | "waitlisted";
export type EventItem = {
  id: string; title: string; description: string; timeZone: string; startsAt: string; endsAt: string; updatedAt: string;
  status: "draft" | "published" | "cancelled"; version: number; capacity: number | null; available: number | null;
  rsvp: EventState | null; rsvpVersion: number; canClaimSeat: boolean; reminderMinutes: number | null;
  /** Set by the cover routes; the picture itself is only ever read through the signed address the cover route returns. */
  coverFileId?: string | null;
  /** Where it happens (a place or an online note); returned by the same read, so it follows the same visibility as the event. */
  location?: string | null;
  /** Set when this event is one date of a repeating one (0328). */
  series?: { id: string; frequency: SeriesFrequency; until: string | null; changed: boolean; /** The same for both halves of a split series. */ root: string; /** Dates still to come. */ dates: number } | null;
};
export type EventPhase = "draft" | "cancelled" | "ended" | "live" | "upcoming";

/** Calendar entry in the shape of the kit calendar: `start` and `end` are wall-clock dates in the event's own time zone. */
export type CalendarEvent = { id: string; title: string; start: Date; end: Date; allDay?: boolean; status: EventItem["status"]; ended: boolean };

type Parts = { year: number; month: number; day: number; hour: number; minute: number };
function parts(ms: number, timeZone: string): Parts {
  const formatted = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(new Date(ms));
  const get = (type: string) => Number(formatted.find((part) => part.type === type)?.value ?? 0);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
}
/** The date and time on a wall clock in `timeZone`, as a Date whose local fields carry them (so calendar maths never depends on the viewer's zone). */
export function wallClock(iso: string, timeZone: string): Date {
  const p = parts(new Date(iso).getTime(), timeZone);
  return new Date(p.year, p.month - 1, p.day, p.hour, p.minute);
}
const pad = (value: number) => String(value).padStart(2, "0");
/** `YYYY-MM-DDTHH:mm` for a form field, on the wall clock of `timeZone`. */
export function toLocalInput(iso: string, timeZone: string): string {
  const p = parts(new Date(iso).getTime(), timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}
/** The instant (ISO, UTC) at which the wall clock of `timeZone` shows `local` (`YYYY-MM-DDTHH:mm`); null when `local` is not a date. */
export function fromLocalInput(local: string, timeZone: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const offset = (ms: number) => { const p = parts(ms, timeZone); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 60000) * 60000; };
  if (Number.isNaN(wall)) return null;
  // The clocks either side of that day. A time that happens twice (clocks go back) takes the first; a time that does not exist (clocks go forward
  // over it) means the next one that does, which is the moment of the change.
  const before = offset(wall - 36 * 3_600_000), after = offset(wall + 36 * 3_600_000);
  const real = [before, after].map((value) => wall - value).filter((ms) => offset(ms) === wall - ms);
  let guess = Math.min(...real);
  if (!real.length) {
    let low = wall - after, high = wall - before;
    while (high - low > 60_000) { const middle = low + Math.floor((high - low) / 120_000) * 60_000; if (offset(middle) === after) high = middle; else low = middle; }
    guess = high;
  }
  const result = new Date(guess);
  return Number.isNaN(result.getTime()) ? null : result.toISOString();
}

export function eventPhase(event: Pick<EventItem, "status" | "startsAt" | "endsAt">, now: number): EventPhase {
  if (event.status === "draft") return "draft";
  if (event.status === "cancelled") return "cancelled";
  if (new Date(event.endsAt).getTime() <= now) return "ended";
  return new Date(event.startsAt).getTime() <= now ? "live" : "upcoming";
}
/** The widest join window the server allows is 24 hours before the start; the link itself is only ever returned inside the event's own window. */
export function mayAskForJoinLink(event: Pick<EventItem, "status" | "startsAt" | "endsAt">, now: number) {
  return event.status === "published" && new Date(event.endsAt).getTime() > now && new Date(event.startsAt).getTime() - 24 * 3_600_000 <= now;
}

const tag = (locale: string) => locale || "en";
export function formatDay(iso: string, timeZone: string, locale = "en", now?: number) {
  // A list given `now` names the year of anything outside this one, so next January does not read like this January.
  const year = (at: Date) => new Intl.DateTimeFormat("en", { timeZone, year: "numeric" }).format(at);
  return new Intl.DateTimeFormat(tag(locale), { timeZone, weekday: "short", month: "short", day: "numeric",
    ...(now !== undefined && year(new Date(iso)) !== year(new Date(now)) ? { year: "numeric" as const } : {}) }).format(new Date(iso));
}
export function formatLongDay(iso: string, timeZone: string, locale = "en") {
  return new Intl.DateTimeFormat(tag(locale), { timeZone, weekday: "long", year: "numeric", month: "long", day: "numeric" }).format(new Date(iso));
}
export function formatTime(iso: string, timeZone: string, locale = "en", zone = false) {
  return new Intl.DateTimeFormat(tag(locale), { timeZone, hour: "numeric", minute: "2-digit", ...(zone ? { timeZoneName: "short" as const } : {}) }).format(new Date(iso));
}
/** `9:00 AM – 10:30 AM EST`, in the event's own time zone. */
export function formatTimeRange(event: Pick<EventItem, "startsAt" | "endsAt" | "timeZone">, locale = "en", /** The person's clock convention (`clockLocale`), where known. */ clocks = locale) {
  return `${formatTime(event.startsAt, event.timeZone, clocks)} – ${formatTime(event.endsAt, event.timeZone, clocks, true)}`;
}
/** `YYYY-MM-DD` of the event's start in its own time zone: the key events are grouped by. */
export function dayKey(iso: string, timeZone: string) {
  const p = parts(new Date(iso).getTime(), timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}
export function groupByDay<T extends Pick<EventItem, "startsAt" | "timeZone">>(events: readonly T[]): { key: string; events: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const event of events) { const key = dayKey(event.startsAt, event.timeZone); groups.set(key, [...(groups.get(key) ?? []), event]); }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([key, list]) => ({ key, events: list }));
}

export const monthPattern = /^(\d{4})-(0[1-9]|1[0-2])$/;
export function monthKey(date: Date) { return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`; }
export function parseMonth(value: string | null | undefined, fallback: Date): Date {
  const match = value ? monthPattern.exec(value) : null;
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, 1) : new Date(fallback.getFullYear(), fallback.getMonth(), 1);
}
export function shiftMonth(date: Date, by: number) { return new Date(date.getFullYear(), date.getMonth() + by, 1); }
/** API range for a month grid: a day of slack each side covers every time zone; the list API allows at most 100 days. */
export function monthRange(month: Date) {
  const from = new Date(Date.UTC(month.getFullYear(), month.getMonth(), 1) - 36 * 3_600_000), to = new Date(Date.UTC(month.getFullYear(), month.getMonth() + 1, 1) + 36 * 3_600_000);
  return { from: from.toISOString(), to: to.toISOString() };
}
/** Week and day views (founder decision, 26 Nov): `?date=YYYY-MM-DD` picks the day (or the Monday-first week holding it), on the viewer's calendar. */
export const datePattern = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export function dateKey(date: Date) { return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; }
export function parseDate(value: string | null | undefined, fallback: Date): Date {
  const match = value ? datePattern.exec(value) : null;
  const date = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
  return date && date.getDate() === Number(match![3]) ? date : new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate());
}
/** Monday of the week holding `date`, like the shared week grid. */
export function weekStart(date: Date) { return new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7)); }
export function shiftDays(date: Date, by: number) { return new Date(date.getFullYear(), date.getMonth(), date.getDate() + by); }
/** API range for a week or day grid, with the same day and a half of slack each side as the month range. */
export function daysRange(first: Date, days: number) {
  const start = Date.UTC(first.getFullYear(), first.getMonth(), first.getDate());
  return { from: new Date(start - 36 * 3_600_000).toISOString(), to: new Date(start + days * 86_400_000 + 36 * 3_600_000).toISOString() };
}
export const eventsViews = ["list", "calendar", "week", "day"] as const;
/** `calendar` is the month grid (its URL value predates the week and day views). */
export type EventsView = typeof eventsViews[number];
export const parseEventsView = (value: string | undefined): EventsView => (eventsViews as readonly string[]).includes(value ?? "") ? value as EventsView : "list";
/** The phone list chips (Harvest Mobile M6): upcoming (the default list), drafts among the upcoming events, and past events. */
export const eventsFilters = ["upcoming", "drafts", "past"] as const;
export type EventsFilter = typeof eventsFilters[number];
export const parseEventsFilter = (value: string | undefined): EventsFilter => (eventsFilters as readonly string[]).includes(value ?? "") ? value as EventsFilter : "upcoming";
/** The 99 days before now (the list API takes at most 100 days), for the Past chip and the past events under an empty upcoming list. */
export const pastRange = (now: number) => ({ from: new Date(now - 99 * 86_400_000).toISOString(), to: new Date(now).toISOString() });
/** The 99-day window `back` steps before the latest one, for loading older past events. */
export const olderRange = (now: number, back: number) => pastRange(now - back * 99 * 86_400_000);
/** The events a phone chip shows: drafts only, or the events that have ended, newest first; upcoming keeps the list as it is. */
export function filterEvents<T extends Pick<EventItem, "status" | "startsAt" | "endsAt">>(events: readonly T[], filter: EventsFilter, now: number): T[] {
  if (filter === "drafts") return events.filter((event) => event.status === "draft");
  if (filter === "past") return events.filter((event) => new Date(event.endsAt).getTime() <= now).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  return [...events];
}
/**
 * The unified phone's All: what is coming first, then drafts, then what has ended (newest first), each event once. `upcoming` is the list's own
 * range, `past` the past range.
 */
export function allEvents<T extends Pick<EventItem, "id" | "status" | "startsAt" | "endsAt">>(upcoming: readonly T[], past: readonly T[], now: number): T[] {
  const ended = filterEvents(past, "past", now), coming = upcoming.filter((event) => new Date(event.endsAt).getTime() > now);
  const both = [...coming, ...ended];
  const ordered = [...coming.filter((event) => event.status !== "draft"), ...both.filter((event) => event.status === "draft"), ...ended.filter((event) => event.status !== "draft")];
  return [...new Map(ordered.map((event) => [event.id, event])).values()];
}
/** The list API range for a grid view; null for the upcoming list, whose range the page sets. */
export function viewRange(view: EventsView, month: Date, date: Date) {
  if (view === "calendar") return monthRange(month);
  if (view === "week") return daysRange(weekStart(date), 7);
  if (view === "day") return daysRange(date, 1);
  return null;
}
export function toCalendarEvents(events: readonly EventItem[], now: number): CalendarEvent[] {
  return events.map((event) => ({ id: event.id, title: event.title, start: wallClock(event.startsAt, event.timeZone), end: wallClock(event.endsAt, event.timeZone), status: event.status,
    ended: new Date(event.endsAt).getTime() <= now }));
}
export function eventsInMonth(events: readonly CalendarEvent[], month: Date) { return events.filter((event) => isSameMonth(event.start, month) || isSameMonth(event.end, month)); }
export const eventDescriptionLimit = 4000;

/**
 * Title of a week ("Nov 23 – 29, 2026"). Range formatting differs between the server's and the browser's ICU (the spaces around the dash), which broke
 * hydration, so the server and the first client render use two plain dates joined by a dash, and the browser switches to its own range format after.
 */
export function weekTitle(first: Date, last: Date, locale: string, hydrated: boolean) {
  const format = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year: "numeric" });
  if (hydrated) return format.formatRange(first, last);
  const short = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" });
  return `${first.getFullYear() === last.getFullYear() ? short.format(first) : format.format(first)} – ${format.format(last)}`;
}

/**
 * One row for a repeating event, so a weekly gathering does not fill a list. The row stands on its first date, in the order given, that is not cancelled;
 * only a series with nothing else left shows a cancelled one. Calendar views show every date.
 */
export function onePerSeries<T extends Pick<EventItem, "series" | "status">>(events: readonly T[]): T[] {
  const chosen = new Map<string, T>();
  for (const event of events) {
    if (!event.series) continue;
    const held = chosen.get(event.series.root);
    if (!held || (held.status === "cancelled" && event.status !== "cancelled")) chosen.set(event.series.root, event);
  }
  return events.filter((event) => !event.series || chosen.get(event.series.root) === event);
}
