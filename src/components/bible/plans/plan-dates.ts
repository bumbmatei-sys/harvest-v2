"use client";
import { useSyncExternalStore } from "react";

/** The calendar day where the person is, as yyyy-mm-dd. */
export const localDate = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const never = () => () => undefined;
/** Today, known only in the browser: null while the server draws the page. */
export const useToday = () => useSyncExternalStore(never, () => localDate(), () => null);
/** A yyyy-mm-dd day as a date at midday, so no time zone moves it to another day when formatted. */
export const asDate = (day: string) => new Date(`${day}T12:00:00`);
