"use client";
import { useFormatter, type DateTimeFormatOptions } from "next-intl";
import { useClockLocale, useMinistryTimeZone } from "@/components/crm/ministry-time-zone";
import { formatClock } from "@/lib/clock";

/** One way to write a livestream's day and time on every screen: the ministry's time zone and the person's clock. */
export function useLiveTime() {
  const format = useFormatter(), zone = useMinistryTimeZone(), locale = useClockLocale();
  const day = (at: string | Date, options: DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) => format.dateTime(new Date(at), { ...options, timeZone: zone });
  const clock = (at: string | Date) => formatClock(new Date(at), locale, zone);
  return { zone, day, clock, when: (at: string | Date, options?: DateTimeFormatOptions) => [day(at, options), clock(at)].join(" · ") };
}
