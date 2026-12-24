"use client";
import { useFormatter, type DateTimeFormatOptions } from "next-intl";
import { useClockLocale, useMinistryTimeZone } from "@/components/crm/ministry-time-zone";
import { formatClock } from "@/lib/clock";

/** A service's days and times, in the ministry's time zone on the person's clock. */
export function useServiceTime() {
  const format = useFormatter(), zone = useMinistryTimeZone(), locale = useClockLocale();
  const day = (at: string | Date, options: DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) => format.dateTime(new Date(at), { ...options, timeZone: zone });
  return { zone, day, clock: (at: string | Date) => formatClock(new Date(at), locale, zone) };
}
