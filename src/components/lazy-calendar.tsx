"use client";
import dynamic from "next/dynamic";
import { useIdlePreload } from "@/hooks/use-idle-preload";
import type { Calendar as CalendarType } from "@/components/ui/calendar";

const load = () => import("@/components/ui/calendar");

/**
 * The date picker (react-day-picker and date-fns) as its own chunk, for forms that show it only in a popover opened by a click: they no longer
 * download it with the page (Phase 8 speed). Same component and props. A picker drawn inline, as soon as its step or sheet shows, keeps the
 * direct import from @/components/ui/calendar so it never appears a moment after the rest.
 */
export const Calendar = dynamic(() => load().then((module) => module.Calendar), { loading: () => null }) as typeof CalendarType;

/** Fetches the date picker's code once the page is idle, so opening the popover that holds it does not wait for the download. */
export function usePreloadCalendar() {
  useIdlePreload(load);
}
