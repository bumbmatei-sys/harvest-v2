"use client";
import { createContext, useContext, useEffect, useRef, useSyncExternalStore } from "react";
import { narrowCookie } from "@/lib/reader-zone";

const QUERY = "(max-width: 1023.98px)";
const subscribe = (changed: () => void) => { const media = window.matchMedia(QUERY); media.addEventListener("change", changed); return () => media.removeEventListener("change", changed); };
const Narrow = createContext(false);

export function NarrowProvider({ initial, remember, children }: { initial: boolean; /** Written only for a signed-in person. */ remember: boolean; children: React.ReactNode }) {
  const narrow = useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => initial);
  // What the cookie says now, not what it said when the page was drawn: a tablet turned and turned back is written both times.
  const written = useRef(initial);
  useEffect(() => {
    if (!remember || narrow === written.current) return;
    document.cookie = `${narrowCookie}=${narrow ? 1 : 0}; path=/; max-age=31536000; samesite=lax`;
    written.current = narrow;
  }, [narrow, remember]);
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
