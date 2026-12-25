"use client";
import { useFormatter, useTranslations } from "next-intl";

/** When an event is, in two lines: one day and its hours, or the days it covers and when it starts. */
export function useEventWhen(startsAt: string | null, endsAt: string | null, timeZone: string): { title: string; detail?: string } {
  const t = useTranslations("PublicEvent"), format = useFormatter();
  if (!startsAt) return { title: t("noDate") };
  const part = (at: string, options: { weekday?: "long"; day?: "numeric" | "2-digit"; month?: "long" | "2-digit"; year?: "numeric"; hour?: "numeric"; minute?: "2-digit" }) => format.dateTime(new Date(at), { ...options, timeZone });
  const clock = (at: string) => part(at, { hour: "numeric", minute: "2-digit" });
  const whole = { weekday: "long", day: "numeric", month: "long" } as const;
  const date = (at: string) => part(at, { year: "numeric", month: "2-digit", day: "2-digit" });
  // An evening that runs past midnight is still one evening.
  if (!endsAt || date(startsAt) === date(endsAt) || Date.parse(endsAt) - Date.parse(startsAt) <= 12 * 3_600_000)
    return { title: part(startsAt, whole), detail: endsAt ? t("hours", { from: clock(startsAt), to: clock(endsAt) }) : undefined };
  const sameMonth = date(startsAt).slice(0, 2) === date(endsAt).slice(0, 2) && date(startsAt).slice(-4) === date(endsAt).slice(-4);
  return {
    title: t("days", { from: part(startsAt, { month: "long", day: "numeric" }), to: part(endsAt, sameMonth ? { day: "numeric" } : { month: "long", day: "numeric" }) }),
    detail: t("starts", { day: part(startsAt, { weekday: "long" }), time: clock(startsAt) }),
  };
}

/** The one address field as a place and what follows it ("Riverside Park", "12 River Road, Dayton"). */
export function placeLines(location: string): { name: string; address?: string } {
  const comma = location.indexOf(",");
  const name = comma < 0 ? location : location.slice(0, comma).trim(), address = comma < 0 ? "" : location.slice(comma + 1).trim();
  return name && address ? { name, address } : { name: location };
}
