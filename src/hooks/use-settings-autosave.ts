"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { quietly, signedInAgain } from "@/lib/session-held";

/** `incomplete`: something on the screen is unfinished and has not been stored (the screens report it, this hook never does). */
export type SettingsAutosaveState = "idle" | "saving" | "saved" | "error" | "incomplete";

/**
 * Autosave for a settings page (no Save button): `schedule(value)` waits `delay` ms after the last change, then calls `save` with the latest value.
 * Only one save runs at a time; a change made while one is in flight is saved right after it. `flush` saves at once (on blur, on leaving the page).
 * A value waiting when the screen closes or the page is left is sent then, so `save` sends its request with `keepalive`. A waiting value is taken off
 * before it is sent, so coming back to the page never sends it again. A page that is closing never gets to the save after the one in flight, so the value
 * waiting behind it is sent beside it, with `leaving` set (a versioned save then names the version the first one is about to make). Schedule only what may be saved as it stands: leaving sends it.
 * A save that must not land after a newer one passes `signal` to its request.
 * `save` returns false when the server refused the value, which shows as the error state; a thrown error does the same.
 */
export function useSettingsAutosave<T>(save: (value: T, leaving?: boolean, signal?: AbortSignal) => Promise<boolean>, { delay = 700 }: { delay?: number } = {}) {
  const [state, setState] = useState<SettingsAutosaveState>("idle");
  const latest = useRef<{ value: T } | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null), running = useRef(false), saveRef = useRef(save), mounted = useRef(true);
  useEffect(() => { saveRef.current = save; });
  const current = useRef<Promise<void>>(Promise.resolve());
  const flight = useRef<AbortController | null>(null);
  // A value sent as the page closed and refused: a page the browser brings back says so instead of reading as saved.
  const refused = useRef(false);
  // The last value that did not go through, to send again once the person is signed in.
  const unsent = useRef<{ value: T } | null>(null);
  const run = useCallback((): Promise<void> => {
    if (running.current || !latest.current) return current.current;
    running.current = true;
    current.current = (async () => {
      if (mounted.current) setState("saving");
      let ok = true;
      while (latest.current) {
        const { value } = latest.current;
        latest.current = null;
        const stop = flight.current = new AbortController();
        try { ok = await quietly(() => saveRef.current(value, false, stop.signal)); } catch { ok = false; }
        // Given up for the newer value that left with the page: that one says how it went.
        if (stop.signal.aborted) ok = true;
        // A newer value waiting replaces a refused one: it is sent next, and only its answer counts.
        unsent.current = ok || latest.current ? null : { value };
        if (!ok && !latest.current) break;
      }
      running.current = false;
      if (mounted.current) setState(ok && !refused.current ? "saved" : "error");
    })();
    return current.current;
  }, []);
  const schedule = useCallback((value: T) => {
    latest.current = { value };
    refused.current = false;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; void run(); }, delay);
  }, [delay, run]);
  const flush = useCallback(() => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } void run(); }, [run]);
  const leave = useCallback(() => {
    flush();
    if (running.current && latest.current) {
      const { value } = latest.current;
      latest.current = null;
      // A save that hands its request this signal gives it up here, so only the newest value is sent. One that does not is followed by this one.
      flight.current?.abort();
      const lost = () => { refused.current = true; if (mounted.current) setState("error"); };
      void saveRef.current(value, true).then((ok) => { if (!ok) lost(); }, lost);
    }
  }, [flush]);
  useEffect(() => {
    mounted.current = true;
    const back = (event: PageTransitionEvent) => { if (event.persisted && refused.current) setState("error"); };
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", back);
    return () => { window.removeEventListener("pagehide", leave); window.removeEventListener("pageshow", back); mounted.current = false; flush(); };
  }, [flush, leave]);
  useEffect(() => {
    const back = () => { if (unsent.current && !latest.current) latest.current = unsent.current; unsent.current = null; flush(); };
    window.addEventListener(signedInAgain, back);
    // What could not be sent without a connection goes once it is back.
    window.addEventListener("online", back);
    return () => { window.removeEventListener(signedInAgain, back); window.removeEventListener("online", back); };
  }, [flush]);
  /** Saves anything waiting and resolves once nothing is in flight, for an action that must run after it. */
  const settle = useCallback(async () => { flush(); await current.current; }, [flush]);
  return { state, schedule, flush, settle };
}
