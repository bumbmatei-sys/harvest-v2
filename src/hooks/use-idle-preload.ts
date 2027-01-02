"use client";
import { useEffect } from "react";
import { whenQuiet } from "@/lib/when-quiet";

/** One part at a time, so several never compete for the line. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Fetches a lazily split part the app wants at hand (the + forms, which must open without a connection), once the page is complete and has been quiet
 * for a few seconds, one part after another, and never for a person who asked their phone to save data. Its files are kept by the browser, so each is
 * downloaded once per version of the app. A failed fetch is ignored: opening the part loads it again.
 */
export function useIdlePreload(load: () => Promise<unknown>, enabled = true) {
  useEffect(() => {
    if (!enabled || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    return whenQuiet(() => { queue = queue.then(() => load()).catch(() => {}); });
  }, [load, enabled]);
}
