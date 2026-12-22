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
export const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
/** The window of days the screen loads around a day: a month either side, which the route accepts (at most 100 days). */
export const windowAround = (day: string) => ({ from: addDays(day, -31), to: addDays(day, 31) });
export const withinWindow = (day: string, window: { from: string; to: string }) => day >= addDays(window.from, 7) && day <= addDays(window.to, -7);

export type CalendarItem = { key: string; kind: "event" | "reminder" | "prayer"; title: string; day: string; time: string | null; place: string | null; href?: string; id?: string; version?: number; done?: boolean };
/** One day's items in time order, items without a time last. */
export const sortItems = (items: readonly CalendarItem[]) => [...items].sort((a, b) => (a.day + (a.time ?? "99:99")).localeCompare(b.day + (b.time ?? "99:99")) || a.title.localeCompare(b.title));

/** Fired on `window` after the + sheet saves a personal reminder (the detail is its day), so an open calendar reads it and opens that day. */
export const reminderSavedEvent = "harvest:reminder-saved";
