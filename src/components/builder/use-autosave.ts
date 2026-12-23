/** Harvest-owned: autosave for the shared builder. It saves what it is given a moment after it changes, one save at a time, and never writes back over what is being typed. */
"use client";
import { useEffect, useRef, useState } from "react";

export function useAutosave<T>({ value, dirty, enabled, save, delay = 1200 }: {
  /** What would be sent now. */ value: T; /** It differs from what is stored. */ dirty: boolean; enabled: boolean;
  /** Stores exactly `value` and records it as stored; false when it failed (the same value is not tried again). */ save: (value: T) => Promise<boolean>; delay?: number;
}) {
  const [saving, setSaving] = useState(false);
  const running = useRef<Promise<void> | null>(null), failed = useRef("");
  useEffect(() => {
    if (!enabled || !dirty || saving || JSON.stringify(value) === failed.current) return;
    const wait = setTimeout(() => {
      setSaving(true);
      running.current = (async () => {
        if (!await save(value)) failed.current = JSON.stringify(value);
        setSaving(false);
      })();
    }, delay);
    return () => clearTimeout(wait);
  });
  /** A save asked for by hand waits for the running one first. */
  const settle = async () => { await running.current; };
  return { saving, settle };
}
