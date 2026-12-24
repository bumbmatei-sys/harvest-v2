"use client";
import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import { narrowCookie } from "@/lib/reader-zone";

const QUERY = "(max-width: 1023.98px)";
const subscribe = (changed: () => void) => { const media = window.matchMedia(QUERY); media.addEventListener("change", changed); return () => media.removeEventListener("change", changed); };
const Narrow = createContext(false);

export function NarrowProvider({ initial, remember, children }: { initial: boolean; /** Written only for a signed-in person. */ remember: boolean; children: React.ReactNode }) {
  const narrow = useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => initial);
  useEffect(() => { if (remember && narrow !== initial) document.cookie = `${narrowCookie}=${narrow ? 1 : 0}; path=/; max-age=31536000; samesite=lax`; }, [narrow, initial, remember]);
  return <Narrow.Provider value={initial}>{children}</Narrow.Provider>;
}

/**
 * Whether the screen is phone-narrow, from the first paint: the server draws what the browser was last time. For the few things the stylesheet
 * cannot choose, such as a search box's words.
 */
export function useNarrow() {
  const initial = useContext(Narrow);
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => initial);
}
