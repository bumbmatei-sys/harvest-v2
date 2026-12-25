"use client";
import { createContext, useContext, useEffect, useRef } from "react";

/** Stores what is typed but not yet added; false keeps the drawer open (the editor inside shows why). */
export type Flush = () => boolean | Promise<boolean>;
/** The drawer's editors register here; closing the drawer (Done, X, Back, a tap outside) runs them first, so typed words are never lost. */
export const DrawerFlush = createContext<Set<Flush> | null>(null);

export function useDrawerFlush(flush: Flush) {
  const set = useContext(DrawerFlush), latest = useRef(flush);
  useEffect(() => { latest.current = flush; });
  useEffect(() => {
    if (!set) return;
    const run = () => latest.current();
    set.add(run);
    return () => { set.delete(run); };
  }, [set]);
}
