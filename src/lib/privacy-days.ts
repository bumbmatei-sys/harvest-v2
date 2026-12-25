import { zonedIsoDate } from "./time-zone";

/** Whole calendar days from today to the deadline, both as days in the ministry's time zone: negative is late, 0 is due today. */
export function daysToDeadline(deadline: Date, now: number, timeZone: string) {
  return Math.round((Date.parse(zonedIsoDate(deadline, timeZone)) - Date.parse(zonedIsoDate(new Date(now), timeZone))) / 86_400_000);
}
