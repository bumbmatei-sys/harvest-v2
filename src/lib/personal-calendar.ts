// The personal calendar's day arithmetic: calendar days as "YYYY-MM-DD" in the person's own time zone, weeks starting on Sunday as in the reference.
const pad = (value: number) => String(value).padStart(2, "0");
export const dayOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parse = (day: string) => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (day: string, count: number) => { const date = parse(day); date.setDate(date.getDate() + count); return dayOf(date); };
/** The seven days of the week (Sunday first) that holds `day`. */
export const weekOf = (day: string) => { const first = addDays(day, -parse(day).getDay()); return Array.from({ length: 7 }, (_, index) => addDays(first, index)); };
/** The calendar day an instant falls on in the person's own time zone, and its clock time as "HH:MM". */
export const localDay = (instant: string) => dayOf(new Date(instant));
export const localTime = (instant: string) => { const date = new Date(instant); return `${pad(date.getHours())}:${pad(date.getMinutes())}`; };
/** A real calendar day as `YYYY-MM-DD` (not 2026-99-99 from an address). */
export const isDay = (value: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const at = Date.parse(`${value}T00:00:00Z`); return Number.isFinite(at) && new Date(at).toISOString().startsWith(value); };
/** The window of days the screen loads around a day: a month either side, which the route accepts (at most 100 days). */
export const windowAround = (day: string) => ({ from: addDays(day, -31), to: addDays(day, 31) });
export const withinWindow = (day: string, window: { from: string; to: string }) => day >= addDays(window.from, 7) && day <= addDays(window.to, -7);

export type CalendarItem = { key: string; kind: "event" | "reminder" | "prayer"; title: string; day: string; time: string | null; place: string | null; href?: string; id?: string; version?: number; done?: boolean };
/** One day's items in time order, items without a time last. */
export const sortItems = (items: readonly CalendarItem[]) => [...items].sort((a, b) => (a.day + (a.time ?? "99:99")).localeCompare(b.day + (b.time ?? "99:99")) || a.title.localeCompare(b.title));

/** Fired on `window` after the + sheet saves a personal reminder (the detail is its day), so an open calendar reads it and opens that day. */
export const reminderSavedEvent = "harvest:reminder-saved";

/** Whether this address still asks for the item (Back after the sheet was closed must not reopen it). */
export const stillAsked = (id: string) => new URLSearchParams(window.location.search).get("open") === id;
/** Drops `open` and `day` from the address once a linked item's sheet is closed. */
export function forgetOpenItem() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("open") && !url.searchParams.has("day")) return;
  url.searchParams.delete("open"); url.searchParams.delete("day");
  window.history.replaceState(null, "", url.pathname + url.search);
}
/** Drops `new` from the address once its form is open, so a reload does not open it again. */
export function forgetNewItem() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("new")) return;
  url.searchParams.delete("new");
  window.history.replaceState(null, "", url.pathname + url.search);
}
