/** Harvest-owned: autosave for the shared builder. It saves what it is given a moment after it changes, one save at a time, tries a failed one again, and never writes back over what is being typed. */
"use client";
import { useEffect, useRef, useState } from "react";
import { useBackOnline } from "@/hooks/use-back-online";
import { quietly, signedInAgain } from "@/lib/session-held";

const waits = [5_000, 15_000, 30_000];
export function useAutosave<T>({ value, dirty, enabled, save, delay = 1200 }: {
  /** What would be sent now. */ value: T; /** It differs from what is stored. */ dirty: boolean; enabled: boolean;
  /** Stores exactly `value` and records it as stored; false when it failed (it is tried again, later each time). */ save: (value: T) => Promise<boolean>; delay?: number;
}) {
  const [saving, setSaving] = useState(false), [failures, setFailures] = useState(0), [attempt, setAttempt] = useState(0);
  const running = useRef<Promise<void> | null>(null);
  const failed = failures > 0 && dirty;
  useEffect(() => {
    if (!enabled || !dirty || saving) return;
    const wait = setTimeout(() => {
      setSaving(true);
      running.current = (async () => {
        const stored = await quietly(() => save(value)).catch(() => false);
        setFailures((count) => stored ? 0 : count + 1);
        setSaving(false);
      })();
    }, failures ? waits[Math.min(failures, waits.length) - 1] : delay);
    return () => clearTimeout(wait);
    // `save` is a new function on every render; the value and the attempt are what start a save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(value), dirty, enabled, saving, failures, attempt, delay]);
  /** A save asked for by hand waits for the running one first. */
  const settle = async () => { await running.current; };
  const retry = () => { setFailures(0); setAttempt((count) => count + 1); };
  useEffect(() => {
    window.addEventListener(signedInAgain, retry);
    return () => window.removeEventListener(signedInAgain, retry);
  }, []);
  // A save that failed is not left waiting out its delay once the connection or the person is back. The server refuses one older than what it holds.
  useBackOnline(() => { if (failed) retry(); });
  return { saving, settle, failed, retry };
}
