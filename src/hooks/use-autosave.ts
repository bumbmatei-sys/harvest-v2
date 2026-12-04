"use client";

import { useEffect, useLayoutEffect, useState } from "react";

export type AutosaveResult = boolean | "retry";

/** Keep scheduling separate from React so timers and connection events can be tested directly. */
export function createAutosave(save: () => Promise<AutosaveResult>, delay: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let revision = 0;
  let queue = Promise.resolve();
  let retry = false;
  let persist = save;

  function updateSave(next: typeof save) {
    persist = next;
  }

  function cancel() {
    clearTimeout(timer);
    revision++;
  }

  function serialize<T>(task: () => Promise<T>) {
    const run = queue.then(task);
    queue = run.then(() => undefined, () => undefined);
    return run;
  }

  function enqueue(shouldSave = () => true) {
    return serialize(async () => {
      if (!shouldSave()) return false;
      const result = await persist();
      retry = result === "retry";
      return result === true;
    });
  }

  function flush() {
    cancel();
    return enqueue();
  }

  function schedule(wait = delay) {
    cancel();
    const scheduled = revision;
    timer = setTimeout(() => {
      void enqueue(() => scheduled === revision).catch(() => undefined);
    }, wait);
  }

  function reconnect() {
    const scheduled = revision;
    return enqueue(() => retry && scheduled === revision);
  }

  return { schedule, flush, cancel, reconnect, serialize, updateSave };
}

/** Debounce draft changes, serialize writes and retry a failed draft when the browser reconnects. */
export function useAutosave(save: () => Promise<AutosaveResult>, delay: number, retryEnabled = true) {
  const [autosave] = useState(() => createAutosave(save, delay));
  useLayoutEffect(() => { autosave.updateSave(save); }, [autosave, save]);
  useEffect(() => autosave.cancel, [autosave]);

  useEffect(() => {
    if (!retryEnabled) return;
    const online = () => { void autosave.reconnect().catch(() => undefined); };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [autosave, retryEnabled]);

  return autosave;
}
