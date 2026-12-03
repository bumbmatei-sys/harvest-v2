"use client";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";

/** The address parameter the phone create menu adds to a list page whose create step is a dialog: `?create=<intent>`. */
export const createIntentParam = "create";
/** The intent already answered on this page, so a dialog rendered twice (header and empty state) opens once. Cleared once the parameter is gone. */
let answered: string | null = null;

/**
 * Create intent (phone create menu): when the address asks for `intent`, run `open` once (the page's own create dialog, never a new form) and
 * remove the parameter without a server round trip (Next keeps useSearchParams in step with the History API, as in use-step-param), so a reload
 * or Back does not reopen it. Opening a dialog changes nothing by itself; the person still submits it. `enabled` false (a read-only viewer) ignores it.
 */
export function useCreateIntent(intent: string, open: () => void, enabled = true) {
  const asked = useSearchParams().get(createIntentParam) === intent;
  const latest = useRef(open);
  useLayoutEffect(() => { latest.current = open; });
  useEffect(() => {
    if (!asked) { if (answered === intent) answered = null; return; }
    if (!enabled || answered === intent) return;
    answered = intent;
    latest.current();
    const url = new URL(window.location.href);
    url.searchParams.delete(createIntentParam);
    window.history.replaceState(null, "", url);
  }, [asked, enabled, intent]);
}
