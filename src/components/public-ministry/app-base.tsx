/** Where links from a public page to the signed-in app start: the app address when the pages also answer on the website address, else nothing. */
"use client";
import { createContext, useContext } from "react";

const AppBase = createContext("");
export const useAppBase = () => useContext(AppBase);
export function AppBaseProvider({ base, children }: { base: string; children: React.ReactNode }) {
  return <AppBase.Provider value={base}>{children}</AppBase.Provider>;
}
