/** Harvest-owned, no kit code: lets a list screen without a search put its ••• in the phone header beside the bell and avatar instead of on a row of its own. */
"use client";
import { useEffect, useSyncExternalStore } from "react";

let current: string | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
function publish(title: string | null) { current = title; listeners.forEach((listener) => listener()); }

/** The title of the sheet the header's ••• opens, or null where the screen asks for none. */
export const useHeaderMore = () => useSyncExternalStore(subscribe, () => current, () => null);

/** Rendered by the screen while it is shown; the header draws the button. The sheet runs the screen's own `[data-list-add]`. */
export function HeaderMore({ title }: { title: string }) {
  useEffect(() => { publish(title); return () => publish(null); }, [title]);
  return null;
}
