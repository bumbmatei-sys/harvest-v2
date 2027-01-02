"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { quietly, signedInAgain } from "@/lib/session-held";

export type AutosaveResult = boolean | "retry";

/** Keep scheduling separate from React so timers and connection events can be tested directly. */
export function createAutosave(save: () => Promise<AutosaveResult>, delay: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let revision = 0;
  let queue = Promise.resolve();
  let retry = false, failed = false;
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
      const result = await quietly(persist);
      retry = result === "retry";
      failed = result !== true;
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

  /** A save that did not go through is made again once the person is signed in. */
  const resume = () => failed ? flush() : Promise.resolve(false);

  return { schedule, flush, cancel, reconnect, resume, serialize, updateSave };
}

/** Debounce draft changes, serialize writes and retry a failed draft when the browser reconnects. */
export function useAutosave(save: () => Promise<AutosaveResult>, delay: number, retryEnabled = true) {
  const [autosave] = useState(() => createAutosave(save, delay));
  useLayoutEffect(() => { autosave.updateSave(save); }, [autosave, save]);
  useEffect(() => autosave.cancel, [autosave]);
  useEffect(() => {
    const back = () => { void autosave.resume().catch(() => undefined); };
    window.addEventListener(signedInAgain, back);
    return () => window.removeEventListener(signedInAgain, back);
  }, [autosave]);

  useEffect(() => {
    if (!retryEnabled) return;
    const online = () => { void autosave.reconnect().catch(() => undefined); };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [autosave, retryEnabled]);

  return autosave;
}

/**
 * A save with no answer of its own (the connection dropped, or the server or a gateway failed) may have been stored. The next save is then refused as older than what is
 * there: `sent` holds what went unanswered, and when the stored record is one of those, it is this editor's own save and not a colleague's.
 */
export const unanswered = (status: number) => status === 0 || status >= 500;
export async function ownSave<S>(sent: readonly string[], read: () => Promise<S | null>, same: (stored: S, body: string) => boolean) {
  if (!sent.length) return null;
  const stored = await read();
  const body = stored === null ? undefined : sent.find((each) => same(stored, each));
  return stored === null || body === undefined ? null : { stored, body };
}

/**
 * One save of an editor that may hear no answer. `sent` is the editor's list (a ref): this keeps what went unanswered and empties it once the record is known.
 * `own` is set when a refusal turned out to be this editor's own stored save: take `own.stored` as acknowledged and send anything newer on top of it.
 * A refusal with no `own` is a real clash. When the record cannot be read back, nobody knows which it was: the answer comes back as status 0, so the editor
 * says it could not save and tries again.
 */
export async function sendKeepingOwn<A extends { ok: true } | { ok: false; status: number }, S>(sent: string[], body: string, send: () => Promise<A>, read: () => Promise<S | null>,
  same: (stored: S, body: string) => boolean) {
  const answer = await send();
  const status = answer.ok ? null : answer.status;
  if (status !== null && unanswered(status)) sent.push(body);
  let unread = false;
  const own = status === 409 ? await ownSave(sent, async () => { const stored = await read().catch(() => null); unread = stored === null; return stored; }, same) : null;
  if (answer.ok || own) sent.length = 0;
  return { answer: unread ? { ...answer, status: 0 } : answer, own };
}

/**
 * Leaving an editor that saves by itself: save, then go. What was typed while that save ran is saved too before going, so nothing is left behind. True when
 * it could not all be saved (or takes too long), and the editor should ask before throwing words away. The editor's own guard stays on until it leaves.
 * `unsaved` says, read at the moment it is called, whether anything on screen is not stored yet.
 */
export function useSaveThenLeave(destination: string | null, flush: () => Promise<boolean>, unsaved: () => boolean, leave: () => void, limit = 8_000) {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (!destination) return;
    let live = true;
    const slow = setTimeout(() => setStuck(true), limit);
    void (async () => {
      let stored = false;
      do stored = await flush().catch(() => false); while (live && stored && unsaved());
      if (!live) return;
      clearTimeout(slow);
      if (stored) leave(); else setStuck(true);
    })();
    return () => { live = false; clearTimeout(slow); setStuck(false); };
    // Only a new destination starts this; the functions are new on every render and read the editor as it is when called.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination]);
  return stuck && destination !== null;
}
