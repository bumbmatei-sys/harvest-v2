"use client";
import { createContext, useContext } from "react";
import { zonedIsoDate } from "@/lib/time-zone";

const Zone = createContext("UTC");

/** Gives task, deal and activity screens the ministry's time zone (the workspace layout provides it). */
const Clock = createContext("en-US");

export function MinistryTimeZoneProvider({ timeZone, clockLocale = "en-US", children }: { timeZone: string; /** The person's clock convention (`clockLocale` on the server). */ clockLocale?: string; children: React.ReactNode }) {
  return <Zone.Provider value={timeZone}><Clock.Provider value={clockLocale}>{children}</Clock.Provider></Zone.Provider>;
}
export const useClockLocale = () => useContext(Clock);
export const useMinistryTimeZone = () => useContext(Zone);
/** "Today" (YYYY-MM-DD) for the ministry's own records: its time zone's day, not the device's or UTC's. */
export const useMinistryToday = () => zonedIsoDate(new Date(), useContext(Zone));
