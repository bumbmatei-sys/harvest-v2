/** Harvest-owned: a planned service as a line of words. */
"use client";
import { useLocale, useTranslations } from "next-intl";
import type { BioPlace } from "@/lib/link-in-bio";

/** Times are the church's own wall clock, so they are formatted as they are; 1 January 2024 was a Monday. */
export function useServiceLine() {
  const t = useTranslations("LinkInBio.public"), locale = useLocale();
  const weekday = (day: number) => new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, day)));
  const clock = (time: string) => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(`2024-01-01T${time}:00Z`));
  return (service: BioPlace["services"][number]) => t("serviceLine", { day: weekday(service.day), time: clock(service.time), name: service.name });
}
