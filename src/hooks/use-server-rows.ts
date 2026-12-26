"use client";
import { useEffect, useEffectEvent, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { dataChangedEvent } from "@/lib/data-changed";

/**
 * State that starts as what the server sent and takes its new answer when the page is read again, for a list that also changes its own rows. Plain
 * useState(initial) keeps the first answer for good, so a saved item waits for a reload. Filters and typed words are other state and are not touched.
 * `server` must be a value the server sent (the same object between renders), never one built during render.
 */
export function useServerRows<T>(server: T): [T, Dispatch<SetStateAction<T>>] {
  const [rows, setRows] = useState(server), [seen, setSeen] = useState(server);
  if (server !== seen) { setSeen(server); setRows(server); }
  return [rows, setRows];
}

/** For a list that asks the server itself with its own filters: ask again when the page is read again, since the props answer no filters. */
export function useOnNewServerData(server: unknown, again: () => void) {
  const seen = useRef(server), ask = useEffectEvent(again);
  useEffect(() => { if (seen.current === server) return; seen.current = server; ask(); }, [server]);
}

/** For rows read in the browser: ask again after anything is saved, such as from Create in the bottom bar over this list. */
export function useDataChanged(again: () => void) {
  const ask = useEffectEvent(again);
  useEffect(() => {
    const heard = () => ask();
    window.addEventListener(dataChangedEvent, heard);
    return () => window.removeEventListener(dataChangedEvent, heard);
  }, []);
}
