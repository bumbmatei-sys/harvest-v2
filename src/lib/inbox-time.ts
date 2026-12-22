import { zonedIsoDate } from "./time-zone";

/** Whole calendar days from `at` back from `now`, both read in `timeZone`. */
export function daysAgo(at: Date, now: Date, timeZone: string) {
  return Math.round((Date.parse(zonedIsoDate(now, timeZone)) - Date.parse(zonedIsoDate(at, timeZone))) / 86_400_000);
}

/**
 * The time column of a phone conversation list (navigation reference): the time today, "Yesterday", the weekday within the last week, else the day
 * and month. `timeZone` is the viewer's own; the returned options carry it, so the day and the clock are always read in the same zone.
 */
export function inboxStamp(at: Date, now: Date, timeZone: string): "yesterday" | { timeZone: string; hour?: "numeric"; minute?: "2-digit"; weekday?: "long"; month?: "short"; day?: "numeric" } {
  const age = daysAgo(at, now, timeZone);
  if (age === 1) return "yesterday";
  return { timeZone, ...(age <= 0 ? { hour: "numeric", minute: "2-digit" } as const : age < 7 ? { weekday: "long" } as const : { month: "short", day: "numeric" } as const) };
}
