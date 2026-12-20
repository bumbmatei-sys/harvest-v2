"use client";
import { useEffect } from "react";
import { useSearchParams } from "next/navigation";

/** Opens Home's Customize Home sheet from anywhere in the shell (the account sheet, Home's customize button): an event when Home is already open, `?customize=1` otherwise. */
export const CUSTOMIZE_HOME_EVENT = "harvest-customize-home";
export const customizeHomeHref = (home: string) => `${home}?customize=1`;
export function requestCustomizeHome() { window.dispatchEvent(new Event(CUSTOMIZE_HOME_EVENT)); }
/** The initial state of the sheet (open when the address asks for it) and the listener for the event. */
export function useCustomizeHomeRequest(open: () => void): boolean {
  const asked = useSearchParams().has("customize");
  useEffect(() => { window.addEventListener(CUSTOMIZE_HOME_EVENT, open); return () => window.removeEventListener(CUSTOMIZE_HOME_EVENT, open); }, [open]);
  return asked;
}
