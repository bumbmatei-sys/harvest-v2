"use client";
/**
 * One form, saved once (docs/plans/done-twice.md). `id` goes with every press until the server says yes, so pressing again after a lost answer gets the
 * first record. After a lost answer the screen says it may already be saved (`Errors.maybeSavedSafe`), and `closed` loads the list behind again.
 */
import { useCallback, useRef } from "react";

export function useOnce() {
  const id = useRef(""), lost = useRef(false);
  const key = useCallback(() => (id.current ||= crypto.randomUUID()), []);
  /** Told how a save ended; true when no usable answer came back. */
  const answered = useCallback((result: { ok: boolean; status?: number }) => {
    if (result.ok) { id.current = ""; lost.current = false; return false; }
    const gone = result.status === 0 || (result.status ?? 0) >= 500;
    lost.current ||= gone;
    return gone;
  }, []);
  /** The form is closed: what may have been saved is read again. */
  const closed = useCallback((reload: () => void) => {
    if (!lost.current) return;
    lost.current = false; id.current = "";
    reload();
  }, []);
  return { key, answered, closed };
}
