import { localDayKey, printableDay } from "@/lib/calendar-day";

/**
 * A link's end is chosen as a day and stored as the end of that day on the organizer's own clock. Both helpers read the clock of the place they run
 * (the browser): the stored instant may already be the next day in UTC.
 */
export function expiryOf(day: string, stored: string | null) {
  if (stored && localDayKey(new Date(stored)) === day) return stored;
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year!, month! - 1, date!, 23, 59).toISOString();
}
/** The stored end as the day it was chosen, ready for the app's (UTC printing) date formatter. */
export const expiryDay = (stored: string) => printableDay(localDayKey(new Date(stored)));
