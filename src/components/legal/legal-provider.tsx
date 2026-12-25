"use client";
import { createContext, useContext } from "react";

const Legal = createContext(false);
/** Whether the legal pages are on (lib/legal-mode), so links appear only where the pages exist. */
export function LegalProvider({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  return <Legal.Provider value={enabled}>{children}</Legal.Provider>;
}
export const useLegalPages = () => useContext(Legal);
