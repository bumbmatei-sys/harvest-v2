"use client";
import { useSyncExternalStore } from "react";

/**
 * The address of the page being waited for, while its outline is drawn (src/components/route-skeleton.tsx). The shell reads it so the title, the menus
 * and the bar already show the new page, from the same registry as always; it is cleared when the page arrives or does not come.
 */
let path: string | null = null;
const listeners = new Set<() => void>();
export function showPendingPage(next: string | null) {
  if (next === path) return;
  path = next;
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function usePendingPage() {
  return useSyncExternalStore(subscribe, () => path, () => null);
}
