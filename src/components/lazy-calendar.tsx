"use client";
import dynamic from "next/dynamic";
import { splitOptions } from "@/lib/split-options";
import { useIdlePreload } from "@/hooks/use-idle-preload";
import type { Calendar as CalendarType } from "@/components/ui/calendar";

const load = () => import("@/components/ui/calendar");

/**
 * The date picker (react-day-picker and date-fns) as its own chunk: the forms that show it in a popover, sheet or dialog no longer download it
 * with the page (Phase 8 speed). Same component and props; it renders on the server as before.
 */
export const Calendar = dynamic(() => load().then((module) => module.Calendar), splitOptions) as typeof CalendarType;

/** Fetches the date picker's code once the page is idle, so opening the popover that holds it does not wait for the download. */
export function usePreloadCalendar() {
  useIdlePreload(load);
}
