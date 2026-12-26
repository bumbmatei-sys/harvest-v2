import { zonedDate } from "./time-zone";

/** A closed ministry is erased this many days after closing. */
export const CLOSING_DAYS = 30;

/** Whole calendar days from now to the erase day in the ministry's time zone, never below zero. */
export function closingDaysLeft(erasedAfter: string | Date, timeZone: string, now = new Date()) {
  const day = (date: Date) => { const { year, month, day } = zonedDate(date, timeZone); return Date.UTC(year, month - 1, day); };
  return Math.min(CLOSING_DAYS, Math.max(0, Math.round((day(new Date(erasedAfter)) - day(now)) / 86_400_000)));
}
