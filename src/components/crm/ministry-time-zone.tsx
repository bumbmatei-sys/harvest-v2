"use client";
import { createContext, useContext } from "react";

const Zone = createContext("UTC");

/** Gives task, deal and activity screens the ministry's time zone (the workspace layout provides it). */
const Clock = createContext("en-US");

export function MinistryTimeZoneProvider({ timeZone, clockLocale = "en-US", children }: { timeZone: string; /** The person's clock convention (`clockLocale` on the server). */ clockLocale?: string; children: React.ReactNode }) {
  return <Zone.Provider value={timeZone}><Clock.Provider value={clockLocale}>{children}</Clock.Provider></Zone.Provider>;
}
export const useClockLocale = () => useContext(Clock);
export const useMinistryTimeZone = () => useContext(Zone);
