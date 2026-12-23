"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/** `incomplete`: something on the screen is unfinished and has not been stored (the screens report it, this hook never does). */
export type SettingsAutosaveState = "idle" | "saving" | "saved" | "error" | "incomplete";

/**
 * Autosave for a settings page (no Save button): `schedule(value)` waits `delay` ms after the last change, then calls `save` with the latest value.
 * Only one save runs at a time; a change made while one is in flight is saved right after it. `flush` saves at once (on blur), `cancel` drops a value
 * still waiting. Leaving never loses one: it is sent when the screen closes and when the page is left, so `save` sends its request with `keepalive`.
 * `save` returns false when the server refused the value, which shows as the error state; a thrown error does the same.
 */
export function useSettingsAutosave<T>(save: (value: T) => Promise<boolean>, { delay = 700 }: { delay?: number } = {}) {
  const [state, setState] = useState<SettingsAutosaveState>("idle");
  const latest = useRef<{ value: T } | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null), running = useRef(false), saveRef = useRef(save), mounted = useRef(true);
  useEffect(() => { saveRef.current = save; });
  const current = useRef<Promise<void>>(Promise.resolve());
  const run = useCallback((): Promise<void> => {
    if (running.current || !latest.current) return current.current;
    running.current = true;
    current.current = (async () => {
      if (mounted.current) setState("saving");
      let ok = true;
      while (latest.current) {
        const { value } = latest.current;
        latest.current = null;
        try { ok = await saveRef.current(value); } catch { ok = false; }
        if (!ok) break;
      }
      running.current = false;
      if (mounted.current) setState(ok ? "saved" : "error");
    })();
    return current.current;
  }, []);
  const schedule = useCallback((value: T) => {
    latest.current = { value };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; void run(); }, delay);
  }, [delay, run]);
  const flush = useCallback(() => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } void run(); }, [run]);
  const cancel = useCallback(() => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } latest.current = null; }, []);
  useEffect(() => {
    mounted.current = true;
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); mounted.current = false; flush(); };
  }, [flush]);
  /** Saves anything waiting and resolves once nothing is in flight, for an action that must run after it. */
  const settle = useCallback(async () => { flush(); await current.current; }, [flush]);
  return { state, schedule, flush, cancel, settle };
}
