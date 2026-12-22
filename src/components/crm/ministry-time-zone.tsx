"use client";
import { createContext, useContext } from "react";

const Zone = createContext("UTC");

/** Gives task, deal and activity screens the ministry's time zone (the workspace layout provides it). */
export function MinistryTimeZoneProvider({ timeZone, children }: { timeZone: string; children: React.ReactNode }) {
  return <Zone.Provider value={timeZone}>{children}</Zone.Provider>;
}
export const useMinistryTimeZone = () => useContext(Zone);
