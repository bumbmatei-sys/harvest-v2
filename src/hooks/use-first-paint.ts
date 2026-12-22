"use client";
import { useHydrated } from "@/hooks/use-hydrated";

/**
 * The server's HTML cannot know the screen size, so it draws the wider screen. Put the returned class on whatever the unified phone draws differently:
 * below 1024px it stays out of sight until the page has hydrated, so a phone never flashes the old screen. Nothing changes afterwards or on wider screens.
 */
export function useFirstPaint() {
  return useHydrated() ? "" : "[[data-unified-phone]_&]:max-lg:invisible";
}
